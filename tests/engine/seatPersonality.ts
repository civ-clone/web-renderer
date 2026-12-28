// Can a computer seat be given a personality of its own, and does a save keep it (civ-clone/web-renderer#2361)? A game
//  is set up through the worker's own receivers with one seat given places on three scales, one of them split out of the original three, and one given none, played a
//  few turns and saved; loaded through the worker's `load` receiver in a second process, the same player stands in the
//  same places, and saving again writes them again. Played with the default rules and with Civilization II's. A seat
//  that names a scale nothing has a place on stops the game before it starts.
//
//   --scenario save <set> <file>      play three turns, save to <file>
//   --scenario load <set> <file>      load <file>, save again
//   --scenario refused <set> <file>   start with a scale nobody has

// Must stay first: seeds `Math.random` before any engine module evaluates.
import {
  offeredScales,
  scalesOffered,
} from '@civ-clone/ui-client/lib/leadersAsked';
import './lib/seed';
import './lib/spawnedClients';
import {
  AggressionScale,
  DevelopmentScale,
  MilitarismScale,
} from '@civ-clone/core-civilization/LeaderScale';
import { mkdtempSync, readFileSync, writeFileSync } from 'fs';
import {
  ArmyScale,
  LearningScale,
  SettlingScale,
} from '@civ-clone/base-leader-personality/Scales';
import Game from '@civ-clone/ui-worker-client/Game';
import Leader from '@civ-clone/core-civilization/Leader';
import { Seat, isSeat } from '@civ-clone/ui-protocol/lib/seats';
import { defaultGame } from '@civ-clone/core-game/defaultGame';
import { instance as engine } from '@civ-clone/core-engine/Engine';
import { execFileSync } from 'child_process';
import { join } from 'path';
import leaderPlace from '@civ-clone/core-civilization/leaderPlace';
import { personalities } from '@civ-clone/base-leader-personality/Personality';
import { playerPlace } from '@civ-clone/base-leader-personality/lib/playerPlace';
import pluginSets from '../../src/js/pluginSets';
import { pluginsFrom } from '@civ-clone/ui-worker-client/Plugins';
import { tmpdir } from 'os';

const NAME = 'seatPersonality',
  // Two of the original scales, and one split out of the third (#2361): it follows militarism until it is set apart.
  OWN = { AggressionScale: 0.5, DevelopmentScale: -1, LearningScale: 0.25 },
  // Leaders who stand off the middle on militarism and development, so that a scale that follows one of those can't
  //  be mistaken for one that follows nothing: Stalin is Militaristic, Genghis Khan that and Expansionist.
  SEATS: Seat[] = [
    { kind: 'human' },
    { kind: 'computer', civilization: 'Russian', personality: OWN },
    { kind: 'computer', civilization: 'Mongol', leader: 'GenghisKhan' },
  ],
  OPTIONS = { width: 40, height: 24, difficulty: 'Chieftain' },
  SCALES = [
    AggressionScale,
    DevelopmentScale,
    MilitarismScale,
    LearningScale,
    ArmyScale,
    SettlingScale,
  ];

// What the game holds of one seat's player.
type Seated = {
  // Its own places, as the game holds them, or null when it holds none for it.
  own: { [scale: string]: number } | null;
  // Where it stands on each scale, as the rules read it.
  stands: number[];
  // Where its leader does.
  leader: number[];
};

type Report = {
  seats: Seated[];
  // The personalities the file written holds, as it has them.
  saved: unknown[];
  errors: string[];
  // What the worker tells a setup of the scales, asked of no seat, of Genghis Khan's, and of his with militarism set.
  scales?: {
    scales: string[];
    unset: { [scale: string]: number };
    follows?: { [scale: string]: string[] };
  }[];
};

const scenarioIndex = process.argv.indexOf('--scenario'),
  scenario = scenarioIndex === -1 ? null : process.argv[scenarioIndex + 1],
  set = scenarioIndex === -1 ? null : process.argv[scenarioIndex + 2],
  file = scenarioIndex === -1 ? null : process.argv[scenarioIndex + 3];

// One game in this process, driven through the worker's receivers as the page drives it, which reports what it saw
//  as a last line of JSON and exits.
const play = (name: string, id: string, path: string): void => {
  const receivers = new Map<string, (data: any, meta?: any) => void>(),
    sent: { channel: string; data: any }[] = [],
    replies: { data: any; id: number }[] = [],
    transport: any = {
      receive: (channel: string, handler: (data: any, meta?: any) => void) => {
        receivers.set(channel, handler);

        return () => {};
      },
      receiveOnce: () => () => {},
      reply: (channel: string, data: any, id: number) => {
        replies.push({ data, id });
      },
      request: () => new Promise(() => {}),
      send: (channel: string, data: any) => {
        sent.push({ channel, data });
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
    ask = async (channel: string, data: unknown): Promise<any> => {
      const id = 1000 + replies.length + sent.length;

      receivers.get(channel)!(data, { id });

      if (!(await until(() => replies.some((reply) => reply.id === id)))) {
        throw new Error(`${channel} wasn't answered`);
      }

      return replies.find((reply) => reply.id === id)!.data;
    },
    errors = (): string[] =>
      sent
        .filter(({ channel }) =>
          ['workerError', 'loadFailed'].includes(channel)
        )
        .map(({ data }) => String(data?.message ?? JSON.stringify(data))),
    // Every seat's player, in order: the barbarians' has no civilization a seat could have chosen.
    seats = (): Seated[] =>
      defaultGame.players
        .entries()
        .slice(0, SEATS.length)
        .map((player) => ({
          own:
            defaultGame
              .extension(personalities)
              .getByPlayer(player)
              ?.places() ?? null,
          stands: SCALES.map((ScaleType) =>
            playerPlace(defaultGame.traits, player, ScaleType)
          ),
          leader: SCALES.slice(0, 3).map((ScaleType) =>
            leaderPlace(
              (player.civilization().leader()?.constructor ?? null) as
                | typeof Leader
                | null,
              ScaleType,
              defaultGame.traits
            )
          ),
        })),
    // The file the worker writes for the page's Save.
    saved = (): { entities: { type?: string; state?: any }[] } => {
      receivers.get('save')!({ name: NAME });

      const message = [...sent]
        .reverse()
        .find(({ channel }) => channel === 'saveGame');

      if (!message) {
        throw new Error(`nothing was saved: ${JSON.stringify(errors())}`);
      }

      return JSON.parse(message.data.data);
    },
    scales: Report['scales'] = [],
    finish = (written: ReturnType<typeof saved> | null): never => {
      const report: Report = {
        scales,
        seats: written === null ? [] : seats(),
        saved:
          written === null
            ? []
            : written.entities
                .filter(({ type }) => type === 'Personality')
                .map(({ state }) => state?._places),
        errors: errors(),
      };

      process.stdout.write(JSON.stringify(report) + '\n');
      process.exit(0);
    };

  let turns = 0;

  engine.on('turn:start', (): void => {
    turns++;
  });

  // Nothing the game throws is the suite's to hear.
  console.error = () => {};
  console.warn = () => {};

  new Game(transport, pluginsFrom(pluginSets as never));

  (async (): Promise<void> => {
    // The person's seat plays itself, so that nobody need answer its choices.
    receivers.get('setOption')!({ name: 'automateLocalPlayer', value: true });

    if (name === 'load') {
      receivers.get('load')!({ data: readFileSync(path, 'utf8') });

      const loaded = await until(() =>
        sent.some(
          ({ channel, data }) =>
            channel === 'loadFailed' ||
            channel === 'workerError' ||
            (channel === 'notification' &&
              typeof data === 'string' &&
              data.startsWith('loaded'))
        )
      );

      if (!loaded) {
        throw new Error('the load never finished');
      }

      finish(errors().length > 0 ? null : saved());

      return;
    }

    await ask('pluginSets', []);
    await ask('choosePluginSet', { id, addOns: [] });

    // As a setup asks, before any game: the scales, and where a seat would stand on those left alone.
    for (const query of [
      null,
      { leader: 'GenghisKhan', personality: {} },
      { leader: 'GenghisKhan', personality: { MilitarismScale: -0.6 } },
      { leader: null, personality: { Nerve: 1, AggressionScale: 9 } },
    ]) {
      scales.push(await ask('leaderScales', query));
    }

    Object.entries({
      ...OPTIONS,
      seats:
        name === 'refused'
          ? [{ kind: 'human' }, { kind: 'computer', personality: { Nerve: 1 } }]
          : SEATS,
    }).forEach(([option, value]) =>
      receivers.get('setOption')!({ name: option, value })
    );

    receivers.get('start')!(null);

    if (name === 'refused') {
      await until(() => errors().length > 0 || turns >= 1);

      process.stdout.write(
        JSON.stringify({
          seats: [],
          saved: [],
          errors: errors(),
          turns,
        }) + '\n'
      );
      process.exit(0);
    }

    if (!(await until(() => turns >= 3 || errors().length > 0))) {
      throw new Error('the game never reached its third turn');
    }

    if (errors().length > 0) {
      finish(null);
    }

    const written = saved();

    writeFileSync(path, JSON.stringify(written));

    finish(written);
  })().catch((error: any): void => {
    process.stderr.write(`${error?.stack ?? error}\n`);
    process.exit(1);
  });
};

if (scenario !== null) {
  if (!['save', 'load', 'refused'].includes(scenario) || !set || !file) {
    process.stderr.write(`FAIL ${NAME}: bad scenario '${scenario}'\n`);
    process.exit(1);
  }

  play(scenario, set, file);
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
      process.stderr.write(`FAIL ${NAME}: stopped before the checks ran\n`);
      process.exitCode = 1;
    }
  });

  const run = (
    name: string,
    id: string,
    path: string
  ): Report & { turns?: number } => {
    try {
      const output = execFileSync(
        process.execPath,
        [process.argv[1], '--scenario', name, id, path],
        {
          encoding: 'utf8',
          env: process.env,
          maxBuffer: 256 * 1024 * 1024,
          timeout: 3 * 60 * 1000,
        }
      );

      return JSON.parse(output.trim().split('\n').slice(-1)[0]);
    } catch (error) {
      process.stderr.write(
        `FAIL ${NAME}: ${name} (${id}) did not report\n${
          (error as any)?.stderr || (error as any)?.message || error
        }\n`
      );
      process.exit(1);
    }
  };

  // What a seat may say of its personality.
  expect(
    'a computer seat can have places of its own, from -1 to 1',
    [
      isSeat({ kind: 'computer', personality: OWN }),
      isSeat({ kind: 'computer', personality: {} }),
      isSeat({ kind: 'computer', personality: { AggressionScale: -1 } }),
    ],
    [true, true, true]
  );
  expect(
    "a person's seat can't, nor a place past the ends, nor one that isn't a number, nor a list",
    [
      isSeat({ kind: 'human', personality: OWN }),
      isSeat({ kind: 'computer', personality: { AggressionScale: 1.5 } }),
      isSeat({ kind: 'computer', personality: { AggressionScale: -2 } }),
      isSeat({ kind: 'computer', personality: { AggressionScale: '1' } }),
      isSeat({ kind: 'computer', personality: { AggressionScale: NaN } }),
      isSeat({ kind: 'computer', personality: [1] }),
      isSeat({ kind: 'computer', personality: null }),
    ],
    [false, false, false, false, false, false, false]
  );

  const directory = mkdtempSync(join(tmpdir(), `${NAME}-`));

  [pluginSets.default, 'civ2'].forEach((id: string): void => {
    const path = join(directory, `${id}.json`),
      played = run('save', id, path),
      loaded = run('load', id, path),
      refused = run('refused', id, path),
      [, given, left] = played.seats;

    expect(`${id}: the game starts and saves`, played.errors, []);
    expect(
      `${id}: the seat given places has them, and no other seat has any`,
      played.seats.map(({ own }) => own),
      [null, OWN, null]
    );
    expect(
      `${id}: its player stands where the seat says, and where its leader does on the scale left out`,
      given?.stands,
      [
        OWN.AggressionScale,
        OWN.DevelopmentScale,
        given?.leader[2],
        // Its own; the army follows its leader's militarism, and settling its own development.
        OWN.LearningScale,
        given?.leader[2],
        OWN.DevelopmentScale,
      ]
    );
    const [none, khan, civil, nobody] = played.scales ?? [],
      pick = (
        answer: typeof none,
        ...names: string[]
      ): (number | undefined)[] => names.map((name) => answer?.unset[name]);

    expect(
      `${id}: a setup is told the eleven scales, and of no seat nothing more`,
      [none?.scales.length, none?.scales.slice(0, 3), none?.unset],
      [11, ['AggressionScale', 'MilitarismScale', 'DevelopmentScale'], {}]
    );
    expect(
      `${id}: and which scales each one follows while it's left alone, for those that follow any`,
      none?.follows,
      {
        LearningScale: ['MilitarismScale'],
        BuildingScale: ['MilitarismScale'],
        ArmyScale: ['MilitarismScale'],
        WarWearinessScale: ['MilitarismScale'],
        SettlingScale: ['DevelopmentScale'],
        SeafaringScale: ['DevelopmentScale'],
        BoldnessScale: ['AggressionScale'],
        StewardshipScale: ['MilitarismScale', 'AggressionScale'],
      }
    );
    expect(
      `${id}: the scales every setup offers are among them, by the names the rules give`,
      scalesOffered(none?.scales ?? [], false),
      offeredScales
    );
    expect(
      `${id}: Genghis Khan's seat, left alone, stands where he does, and what follows a scale follows his`,
      pick(
        khan,
        'DevelopmentScale',
        'SettlingScale',
        'MilitarismScale',
        'ArmyScale',
        'LearningScale'
      ),
      [1, 1, 1, 1, -1]
    );
    expect(
      `${id}: with militarism set, what follows it follows that, and militarism left alone would be his again`,
      pick(civil, 'MilitarismScale', 'ArmyScale', 'LearningScale'),
      [1, -0.6, 0.6]
    );
    expect(
      `${id}: a seat with no leader yet, and places nobody can stand on, is told the middle`,
      pick(nobody, 'AggressionScale', 'BoldnessScale'),
      [0, 0]
    );
    expect(
      `${id}: the leaders seated stand off the middle on the scales the others follow`,
      [given?.leader[2], left?.leader[1], left?.leader[2]],
      [1, 1, 1]
    );
    expect(
      `${id}: a seat given none stands where its leader does`,
      left?.stands,
      left === undefined
        ? undefined
        : [
            ...left.leader,
            // Learning is militarism turned round; the army and settling follow militarism and development.
            0 - left.leader[2],
            left.leader[2],
            left.leader[1],
          ]
    );
    expect(`${id}: the file holds the one personality`, played.saved, [OWN]);

    expect(`${id}: the file loads`, loaded.errors, []);
    expect(
      `${id}: loaded, every seat stands where it did`,
      loaded.seats,
      played.seats
    );
    expect(
      `${id}: and saving again writes the personality again`,
      loaded.saved,
      [OWN]
    );

    expect(
      `${id}: a scale nothing has a place on stops the game before it starts`,
      [
        refused.errors.length,
        /There is no 'Nerve'/.test(refused.errors[0] ?? ''),
        refused.turns,
      ],
      [1, true, 0]
    );
  });

  finished = true;

  if (failures.length > 0) {
    process.stderr.write(
      `FAIL ${NAME}: ${failures.length} of ${checks} checks\n  ${failures.join(
        '\n  '
      )}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS ${NAME} (${checks} checks)\n`);
}
