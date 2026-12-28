// Can a game be passed between people as a file (#2128)? Two people and a computer player, each person at a page of
//  their own, in a process of its own here, through the worker's own `Game`:
//
// - the game stops when the turn comes of a person who isn't at the page, and the page is told whose it is;
// - the save made there keeps both people's seats, which game it is, and what the one away was told meanwhile;
// - loaded, it is played as the player whose turn it is, who is sent their own game and nobody else's, and is told
//   what the file kept for them when their turn is handed over;
// - what ends the game for everyone, or cheats, isn't one player's to do;
// - and so on round, each save the same game a turn or so further on.
//
// Each person's turns are played by automation, so that nobody need answer for them, but for the last file, which is
//  opened by hand.
//
//   --scenario start <out>        set the game up, play to the second person's turn, save to <out>
//   --scenario pass <in> <out>    load <in>, play to the other person's turn, save to <out>
//   --scenario open <in>          load <in> by hand, and try what one player may not do

// Must stay first: seeds `Math.random` before any engine module evaluates.
import './lib/seed';
import './lib/spawnedClients';
import { execFileSync } from 'child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { ClientDescriptor } from '@civ-clone/core-save-game/SaveGame';
import { instance as clientRegistryInstance } from '@civ-clone/core-client/ClientRegistry';
import { instance as currentPlayerRegistryInstance } from '@civ-clone/core-player/CurrentPlayerRegistry';
import { instance as playerRegistryInstance } from '@civ-clone/core-player/PlayerRegistry';
import { instance as turnInstance } from '@civ-clone/core-turn-based-game/Turn';
import Game from '@civ-clone/ui-worker-client/Game';
import GameResult from '@civ-clone/core-turn-based-game/GameResult';
import { instance as engineInstance } from '@civ-clone/core-engine/Engine';
import civOnePlugins from './lib/plugins';
import reconstituteData from '@civ-clone/core-data-client/reconstituteData';
import { savedSeats } from '@civ-clone/ui-protocol/lib/savedSeats';

type Report = {
  // What went wrong before there was anything to report.
  failed: string | null;
  // The players the page was sent whole, by id: its own, and nobody else's. And whether it was told the game is other
  //  people's too.
  sentWhole: string[];
  shared: boolean;
  // Each player's client, by class name, in player order.
  bound: string[];
  // Whose turn the game stopped at, as the page was told, and the player's id.
  passedOn: { name: string | null; civilization: string | null } | null;
  // Each player's civilization, in the game's order.
  civilizations: string[];
  stoppedAt: string | null;
  turn: number;
  // Of the file the scenario loaded: what it kept for the player it was opened as.
  kept: unknown[];
  // What the page was told as notifications of the game, in the order it was sent.
  told: unknown[];
  // The order the page was sent the game, the turn and what the file kept.
  order: string[];
  // Whether retiring ended the game, and whether a cheat was listened for.
  retired: boolean;
  cheats: boolean;
  // Whether an ending, were there one, would offer to keep playing.
  keepPlaying: boolean | null;
  // Of the file the scenario wrote.
  clients: ClientDescriptor[];
  gameId: unknown;
  notices: { [playerId: string]: unknown[] };
  // Whose it says it is to open.
  opensAs: string | null;
  current: unknown;
};

const SEATS = [
    { kind: 'human', name: 'Ann' },
    { kind: 'human', name: 'Bob' },
    { kind: 'computer' },
  ],
  OPTIONS = { width: 40, height: 25, difficulty: 'Chieftain' },
  // Enough for each of them to found a city and be told of something there while the other plays.
  ROUNDS = 10;

const scenarioIndex = process.argv.indexOf('--scenario'),
  scenario = scenarioIndex === -1 ? null : process.argv[scenarioIndex + 1],
  [input, output] =
    scenarioIndex === -1 ? [] : process.argv.slice(scenarioIndex + 2);

// One page's part of the game in this process, driven through the worker's receivers as the page drives it, which
//  reports what it saw as a last line of JSON and exits.
const play = (name: string, from: string, to?: string): void => {
  const receivers = new Map<string, (data: any, meta?: any) => void>(),
    sent: { channel: string; data: any }[] = [],
    transport: any = {
      receive: (channel: string, handler: (data: any, meta?: any) => void) => {
        receivers.set(channel, handler);

        return () => receivers.delete(channel);
      },
      receiveOnce: () => () => {},
      reply: () => {},
      request: () => new Promise(() => {}),
      send: (channel: string, data: any) => {
        // As it crosses to the page.
        sent.push({ channel, data: structuredClone(data) });
      },
    },
    until = async (done: () => boolean, tries = 6000): Promise<boolean> => {
      for (let i = 0; i < tries; i++) {
        if (done()) {
          return true;
        }

        await new Promise((resolve) => setTimeout(resolve, 10));
      }

      return false;
    },
    has = (channel: string): boolean =>
      sent.some((message) => message.channel === channel),
    report: Report = {
      failed: null,
      sentWhole: [],
      shared: false,
      bound: [],
      passedOn: null,
      civilizations: [],
      stoppedAt: null,
      turn: 0,
      kept: [],
      told: [],
      order: [],
      retired: false,
      cheats: false,
      keepPlaying: null,
      clients: [],
      gameId: null,
      notices: {},
      opensAs: null,
      current: null,
    },
    finish = (failed: string | null = null): never => {
      report.failed = failed;
      report.sentWhole = [
        ...new Set(
          sent
            .filter(({ channel }) => channel === 'gameData')
            .map(({ data }) => (reconstituteData(data) as any).player.id)
        ),
      ];
      report.shared = sent
        .filter(({ channel }) => channel === 'gameData')
        .every(({ data }) => (reconstituteData(data) as any).shared === true);
      report.bound = playerRegistryInstance
        .entries()
        .map(
          (player) =>
            clientRegistryInstance.getBy('player', player)[0]?.constructor
              .name ?? 'none'
        );
      report.turn = turnInstance.value();
      report.civilizations = playerRegistryInstance
        .entries()
        .map((player) => player.civilization().sourceClass().name);
      report.told = sent
        .filter(({ channel }) => channel === 'gameNotification')
        .map(({ data }) => data);
      report.order = sent
        .map(({ channel }) => channel)
        .filter((channel) =>
          ['gameData', 'turnStarted', 'gameNotification', 'passOn'].includes(
            channel
          )
        )
        // Each once, where it first came.
        .filter((channel, index, all) => all.indexOf(channel) === index);

      process.stdout.write(JSON.stringify(report) + '\n');
      process.exit(0);
    },
    // The game stopped at somebody else's turn, and the file the page then asks for.
    passOn = async (): Promise<void> => {
      if (!(await until(() => has('passOn') || has('workerError')))) {
        finish('the game never stopped at the other person’s turn');
      }

      if (has('workerError')) {
        finish(
          JSON.stringify(sent.find(({ channel }) => channel === 'workerError'))
        );
      }

      report.passedOn = sent.find(({ channel }) => channel === 'passOn')!.data;
      report.stoppedAt =
        currentPlayerRegistryInstance.entries()[0]?.id() ?? null;

      // As the page asks for it (`GameSaves.passOn`).
      receivers.get('save')!({ name: 'passed on', passOn: true });

      const saved = sent.find(({ channel }) => channel === 'saveGame');

      if (!saved) {
        finish('nothing was saved');
      }

      const file = JSON.parse(saved!.data.data);

      report.clients = file.clients;
      report.gameId = file.game ?? null;
      report.notices = file.notices ?? {};
      report.opensAs = file.opensAs ?? null;
      report.current = file.registries.currentPlayers[0] ?? null;

      writeFileSync(to!, saved!.data.data);
    };

  // Nothing the game throws is the suite's to hear.
  console.error = () => {};
  console.warn = () => {};

  new Game(transport, civOnePlugins);

  (async (): Promise<void> => {
    if (name === 'start') {
      // Whoever is at the page has automation play for them, so that nobody need answer for them.
      receivers.get('setOption')!({ name: 'automateLocalPlayer', value: true });

      Object.entries({ ...OPTIONS, seats: SEATS }).forEach(([option, value]) =>
        receivers.get('setOption')!({ name: option, value })
      );

      to = from;

      receivers.get('start')!(null);

      await passOn();

      finish();
    }

    const data = readFileSync(from, 'utf8'),
      file = JSON.parse(data),
      [current] = file.registries.currentPlayers;

    report.kept = file.notices?.[current] ?? [];

    if (name === 'pass') {
      receivers.get('setOption')!({ name: 'automateLocalPlayer', value: true });
    }

    receivers.get('load')!({ data });

    if (name === 'pass') {
      await passOn();

      finish();
    }

    // By hand: the turn is handed over, with what the file kept, and then what isn't one player's to do is tried.
    if (
      !(await until(
        () => has('turnStarted') || has('loadFailed') || has('passOn')
      ))
    ) {
      finish('the turn was never handed over');
    }

    if (has('loadFailed')) {
      finish(
        JSON.stringify(sent.find(({ channel }) => channel === 'loadFailed'))
      );
    }

    // As long as anything it did would take to be said.
    receivers.get('retire')?.(null);

    await new Promise((resolve) => setTimeout(resolve, 100));

    report.retired = has('gameOver');
    report.cheats = [...receivers.keys()].some((channel) =>
      /^cheat/i.test(channel)
    );

    // An ending, however it came: what the page is told of it.
    engineInstance.emit(
      'game:over',
      new GameResult('retired', null, turnInstance.value())
    );

    await new Promise((resolve) => setTimeout(resolve, 100));

    report.keepPlaying =
      sent.find(({ channel }) => channel === 'gameOver')?.data.keepPlaying ??
      null;

    finish();
  })().catch((error: any): void => {
    process.stderr.write(`${error?.stack ?? error}\n`);
    process.exit(1);
  });
};

if (scenario !== null) {
  if (!['start', 'pass', 'open'].includes(scenario) || !input) {
    process.stderr.write(`FAIL playByFile: bad scenario '${scenario}'\n`);
    process.exit(1);
  }

  play(scenario, input, output);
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
      process.stderr.write('FAIL playByFile: stopped before the checks ran\n');
      process.exitCode = 1;
    }
  });

  const run = (...args: string[]): Report => {
    try {
      const out = execFileSync(
        process.execPath,
        [...process.execArgv, __filename, '--scenario', ...args],
        { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 }
      );

      return JSON.parse(out.trim().split('\n').pop()!);
    } catch (error: any) {
      process.stderr.write(
        `FAIL playByFile: '${args[0]}' failed\n${error?.stderr ?? error}\n`
      );
      process.exit(1);
    }
  };

  const directory = mkdtempSync(join(tmpdir(), 'play-by-file-')),
    path = (index: number): string => join(directory, `${index}.json`),
    seatsOf = (clients: ClientDescriptor[]) =>
      clients.map(({ kind, name }) => (kind === 'human' ? name ?? '' : kind));

  const started = run('start', path(0)),
    [ann, bob] = started.clients.map(({ playerId }) => playerId) as [
      string,
      string
    ];

  expect('the game starts', started.failed, null);
  expect(
    'each person has a client of their own, and the computer its own',
    started.bound,
    ['DataTransferClient', 'DataTransferClient', 'SimpleAIClient']
  );
  expect(
    'the first person plays at the page, and is sent only their own game, which it says is other people’s too',
    [started.sentWhole, started.shared],
    [[ann], true]
  );
  expect(
    "the game stops at the second person's turn, and the page is told whose it is",
    [started.passedOn?.name, started.stoppedAt, started.current],
    ['Bob', bob, bob]
  );
  expect('the save keeps both people’s seats', seatsOf(started.clients), [
    'Ann',
    'Bob',
    'ai',
  ]);
  expect(
    'each player has a civilization of their own, the people’s drawn for them without their being asked',
    [started.civilizations.length, new Set(started.civilizations).size],
    [3, 3]
  );
  expect(
    'and says which game it is',
    typeof started.gameId === 'string' && started.gameId !== '',
    true
  );
  expect(
    'the page lists both people’s seats from the file',
    savedSeats(JSON.parse(readFileSync(path(0), 'utf8'))).map(
      ({ seat }) => seat.name ?? seat.kind
    ),
    ['Ann', 'Bob', 'computer']
  );
  expect(
    'and says whose turn it was saved at, naming only what that player knows: nobody else, this early',
    savedSeats(JSON.parse(readFileSync(path(0), 'utf8'))).map(
      ({ current, known }) => [current, known]
    ),
    [
      [false, false],
      [true, true],
      [false, false],
    ]
  );

  let last = started,
    toldOfKept = 0;

  for (let round = 1; round <= ROUNDS; round++) {
    const [here, away, awayName] =
        round % 2 === 1 ? [bob, ann, 'Ann'] : [ann, bob, 'Bob'],
      passed = run('pass', path(round - 1), path(round));

    expect(`round ${round}: the file loads and is played`, passed.failed, null);
    expect(
      `round ${round}: it is played as the player whose turn it is, who is sent only their own game`,
      passed.sentWhole,
      [here]
    );
    expect(
      `round ${round}: it stops at the other person’s turn`,
      [passed.passedOn?.name, passed.stoppedAt, passed.current],
      [awayName, away, away]
    );
    expect(
      `round ${round}: both people’s seats are kept, and it is the same game`,
      [seatsOf(passed.clients), passed.gameId],
      [['Ann', 'Bob', 'ai'], started.gameId]
    );
    expect(
      `round ${round}: the game has gone on`,
      passed.turn === last.turn + (round % 2 === 1 ? 1 : 0),
      true
    );
    expect(
      `round ${round}: the file says it is the next person’s to open`,
      passed.opensAs,
      passed.stoppedAt
    );
    expect(
      `round ${round}: what the file kept for the player is what they are told first`,
      passed.told.slice(0, passed.kept.length),
      passed.kept
    );
    expect(
      `round ${round}: and is what the file before it had for them`,
      passed.kept,
      last.notices[here] ?? []
    );
    expect(
      `round ${round}: nothing is kept for the player who has just played`,
      passed.notices[here] ?? [],
      []
    );

    toldOfKept += passed.kept.length;
    last = passed;
  }

  expect(
    'somebody was told of something that happened while they were away',
    toldOfKept > 0,
    true
  );

  const opened = run('open', path(ROUNDS)),
    opener = ROUNDS % 2 === 1 ? ann : bob;

  expect('the last file opens by hand', opened.failed, null);
  expect('as the player whose turn it is', opened.sentWhole, [opener]);
  expect(
    'who is sent the game, then the turn, then what the file kept for them',
    opened.order,
    [
      'gameData',
      'turnStarted',
      ...(opened.kept.length > 0 ? ['gameNotification'] : []),
    ]
  );
  expect(
    'and told what it kept before anything else',
    opened.told.slice(0, opened.kept.length),
    opened.kept
  );
  expect(
    'one player can neither end the game for everyone nor cheat, and an ending doesn’t offer to keep playing',
    [opened.retired, opened.cheats, opened.keepPlaying],
    [false, false, false]
  );

  // A file is anybody's to have written: what it keeps for a player is told only where it is a notice, and only what
  //  a notice has.
  const other = opener === ann ? bob : ann,
    lastFile = JSON.parse(readFileSync(path(ROUNDS), 'utf8')),
    edited = (name: string, changes: object): string => {
      const to = join(directory, `${name}.json`);

      writeFileSync(to, JSON.stringify({ ...lastFile, ...changes }));

      return to;
    },
    hostile = run(
      'open',
      edited('hostile', {
        notices: {
          [opener]: [
            'words',
            null,
            ['a list'],
            { key: 'City.grown', data: {} },
            { hierarchy: 'none', objects: {} },
            { hierarchy: { '#ref': 'Notification-1' } },
            {
              hierarchy: { '#ref': 'Notification-1' },
              objects: {
                'Notification-1': {
                  _: 'Notification',
                  __: ['Notification', 'DataObject'],
                  id: 'Notification-1',
                  bubble: true,
                  data: null,
                  key: 'Odd.one',
                },
              },
              open: 'not a function',
            },
          ],
        },
      })
    );

  expect('a file with odd notices opens', hostile.failed, null);
  expect(
    'and of them, only what is a notice is told, as a notice alone',
    [
      Object.keys(hostile.told[0] as object),
      (hostile.told[0] as any).objects['Notification-1'].key,
      hostile.told.every(
        (told: any) => typeof told.objects === 'object' && !('open' in told)
      ),
    ],
    [['hierarchy', 'objects'], 'Odd.one', true]
  );

  // A save one player made for themself while it was another's turn (Save Game, or an autosave) says it is theirs,
  //  and opens as them: the game is then waiting to be passed on, as it was.
  const theirs = run('open', edited('theirs', { opensAs: other }));

  expect('a save of the player not at turn opens', theirs.failed, null);
  expect(
    'as them, with the game waiting to be passed on',
    [theirs.sentWhole, theirs.order.includes('passOn')],
    [[other], true]
  );

  // And a file with nothing where its players at turn should be opens as the first person.
  const odd = run(
    'open',
    edited('odd', {
      opensAs: 5,
      registries: { ...lastFile.registries, currentPlayers: 'nobody' },
    })
  );

  expect(
    'a file that doesn’t say whose it is says why it won’t load, or opens',
    odd.failed === null || /loadFailed/.test(odd.failed),
    true
  );

  finished = true;

  if (failures.length > 0) {
    process.stderr.write(
      `FAIL playByFile: ${
        failures.length
      } of ${checks} checks\n  ${failures.join('\n  ')}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS playByFile (${checks} checks)\n`);
}
