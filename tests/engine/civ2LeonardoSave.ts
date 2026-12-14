// A Civ2 save made before Leonardo's Workshop came from the Upgrades plugin still loads and plays as it did. The
//  fixture was made by `--save` on main at da487a1d, when civ2-wonder had the Wonder's rules itself, through the
//  worker's own receivers as the page drives them: a small civ2 game, a few turns in, saved twice. `building`: two
//  players' cities each building the Wonder, the first's paid for in full with a Warrior in the city, the second's part
//  way. `built`: the first's then completed, which drops the second's build. Each is loaded in a process of its own,
//  through the worker's own load path, as "Load Game" does:
//  - it loads, with the Wonder standing where it stood and whose it was, and each build of it as it was;
//  - the Wonder's rules are the plugin's, and civ2-wonder has none of them;
//  - `building`: the paid-for build completes at its player's turn start, and the other is dropped, as they always were;
//  - its rules work: an advance that makes the Warrior obsolete upgrades it, with the Wonder as the cause;
//  - the game plays on without a worker error.
//
//   node tools/run-suite.js engine civ2LeonardoSave
//   node tools/run-suite.js engine civ2LeonardoSave -- --save <file>   (to make the fixture again, on a checkout of main)

import './lib/seed';
import { gunzipSync, gzipSync } from 'zlib';
import { readFileSync, writeFileSync } from 'fs';
import { spawnSync } from 'child_process';
import Game from '@civ-clone/ui-worker-client/Game';
import { defaultGame } from '@civ-clone/core-game/defaultGame';
import { instance as engine } from '@civ-clone/core-engine/Engine';
import { join } from 'path';
import pluginSets from '../../src/js/pluginSets';
import { pluginsFrom } from '@civ-clone/ui-worker-client/Plugins';
import { typeNameOf } from '@civ-clone/core-data-object/DataObject';

const FIXTURE = join(
    process.cwd(),
    'tests',
    'engine',
    'fixtures',
    'civ2-leonardo-save.json.gz'
  ),
  saving = process.argv.indexOf('--save'),
  name = 'civ2LeonardoSave';

const failures: string[] = [];
let checks = 0,
  finished = false,
  turns = 0;

const expect = (description: string, actual: unknown, expected: unknown) => {
  checks++;

  const [a, e] = [actual, expected].map((value) => JSON.stringify(value));

  if (a !== e) {
    failures.push(`${description}\n    expected: ${e}\n    actual:   ${a}`);
  }
};

const fail = (reason: string, error?: unknown): never => {
  process.stderr.write(
    `FAIL ${name}: ${reason}\n${
      error instanceof Error ? error.stack : String(error ?? '')
    }\n`
  );
  process.exit(1);

  throw new Error(reason);
};

// A run that stops before it reports has checked nothing (#473).
process.on('exit', (code: number): void => {
  if (code === 0 && !finished) {
    process.stderr.write(`FAIL ${name}: stopped before the checks ran\n`);
    process.exitCode = 1;
  }
});

process.on('uncaughtException', (error) => fail('uncaught exception', error));
process.on('unhandledRejection', (error) => fail('unhandled rejection', error));

engine.on('turn:start', (): void => {
  turns++;
});

const receivers = new Map<string, (data: any, meta?: any) => void>(),
  sent: { channel: string; data: any }[] = [],
  replies: { channel: string; data: any; id: number }[] = [],
  transport: any = {
    receive: (channel: string, handler: (data: any) => void) => {
      receivers.set(channel, handler);

      return () => {};
    },
    receiveOnce: () => () => {},
    reply: (channel: string, data: any, id: number) => {
      replies.push({ channel, data, id });
    },
    request: () => new Promise(() => {}),
    send: (channel: string, data: any) => {
      sent.push({ channel, data });
    },
  },
  until = async (done: () => boolean, tries = 60000): Promise<boolean> => {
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

    let answered: { data: any } | undefined;

    await until(() => {
      answered = replies.find((candidate) => candidate.id === id);

      return answered !== undefined;
    });

    return answered?.data ?? fail(`${channel} wasn't answered`);
  },
  workerErrors = () =>
    sent
      .filter(({ channel }) => channel === 'workerError')
      .map(({ data }) => data),
  named = (Item: unknown): string | null =>
    Item === undefined || Item === null ? null : typeNameOf(Item as never),
  available = (name: string): any =>
    defaultGame.availableCityBuildItems
      .entries()
      .find((Item) => named(Item) === name) ??
    fail(`there is no ${name} to build`),
  advance = (name: string): any =>
    defaultGame.advances.entries().find((Advance) => named(Advance) === name) ??
    fail(`there is no advance ${name}`),
  // Where each Leonardo's Workshop stands, and whose it is, by player.
  workshops = () =>
    defaultGame.wonders
      .entries()
      .filter((wonder) => named(wonder.constructor) === 'LeonardosWorkshop')
      .map((wonder) => [
        wonder.city().id(),
        defaultGame.players.entries().indexOf(wonder.city().player()),
      ]),
  // What each city is building, and with how many shields, for those building Leonardo's Workshop.
  buildingIt = () =>
    defaultGame.cities
      .entries()
      .map((city) => defaultGame.cityBuilds.getByCity(city))
      .filter(
        (cityBuild) =>
          named(cityBuild.building()?.item()) === 'LeonardosWorkshop'
      )
      .map((cityBuild) => [
        cityBuild.city().id(),
        cityBuild.progress().value(),
      ]);

console.error = () => {};
console.warn = () => {};

new Game(transport, pluginsFrom(pluginSets as never));

// The state the scenario was saved in, `building` or `built`, for each load; with neither, both are loaded, each in a
//  process of its own, as a load needs an engine that hasn't started a game.
const fixture = (): string | null => {
  const index = process.argv.indexOf('--fixture');

  return index === -1 ? null : process.argv[index + 1] ?? null;
};

const save = async (file: string): Promise<void> => {
  receivers.get('setOption')!({ name: 'automateLocalPlayer', value: true });

  await ask('pluginSets', []);
  await ask('choosePluginSet', { id: 'civ2', addOns: [] });

  Object.entries({
    width: 24,
    height: 20,
    difficulty: 'Chieftain',
    seats: [{ kind: 'human' }, { kind: 'computer' }],
  }).forEach(([option, value]) =>
    receivers.get('setOption')!({ name: option, value })
  );

  const written: { [state: string]: object } = {},
    saved = (): object => {
      receivers.get('save')!({ name });

      const message = [...sent]
        .reverse()
        .find(({ channel }) => channel === 'saveGame');

      return {
        // What the game held as it was saved, for the load to compare.
        expected: { workshops: workshops(), buildingIt: buildingIt() },
        save: JSON.parse(message?.data?.data ?? fail('nothing was saved')),
      };
    };

  // Once both players have a city, there and then: each city is building Leonardo's Workshop, the first player's paid
  //  for in full and the second's part way, with a Warrior in the first's city (`building`); then the first's is
  //  completed, which drops the second's build (`built`).
  engine.on('turn:start', (): void => {
    if ('built' in written) {
      return;
    }

    const [first, second] = defaultGame.players.entries(),
      [home] = defaultGame.cities.getByPlayer(first),
      [rival] = defaultGame.cities.getByPlayer(second);

    if (home === undefined || rival === undefined) {
      return;
    }

    const Workshop = available('LeonardosWorkshop'),
      Warrior = available('Warrior'),
      rivalBuild = defaultGame.cityBuilds.getByCity(rival),
      homeBuild = defaultGame.cityBuilds.getByCity(home);

    [first, second].forEach((player) =>
      defaultGame.playerResearch
        .getByPlayer(player)
        .addAdvance(advance('Invention'))
    );

    rivalBuild.build(Workshop);
    rivalBuild.progress().add(100, name);

    defaultGame.units.register(
      new Warrior(home, first, home.tile(), defaultGame.rules)
    );

    homeBuild.build(Workshop);
    homeBuild.progress().add(homeBuild.cost().value(), name);

    written.building = saved();

    homeBuild.check();

    written.built = saved();
  });

  receivers.get('start')!(null);

  if (!(await until(() => 'built' in written))) {
    fail(`no game was ready: ${JSON.stringify(workerErrors())}`);
  }

  writeFileSync(file, gzipSync(JSON.stringify(written)));

  finished = true;
  console.log(
    `saved ${file}: ${JSON.stringify(
      Object.fromEntries(
        Object.entries(written).map(([state, { expected }]: any) => [
          state,
          expected,
        ])
      )
    )}`
  );
  process.exit(0);
};

const load = async (state: string): Promise<void> => {
  const { expected, save: saved } = JSON.parse(
      gunzipSync(readFileSync(FIXTURE)).toString('utf8')
    )[state],
    home: string | undefined = expected.buildingIt[0]?.[0],
    upgraded: (string | null)[][] = [],
    rulesNow = () => [
      defaultGame.rules
        .entries()
        .some((rule) => (rule.id() ?? '').startsWith('leonardos-workshop:')),
      defaultGame.rules
        .entries()
        .filter((rule) => /^civ2-wonder:.*leonardo/i.test(rule.id() ?? ''))
        .map((rule) => rule.id()),
    ],
    // What the game holds at each point, taken there and then: the game is played on in the engine's own time, with
    //  no pause for this to look.
    seen: { [point: string]: unknown } = {};

  let loadedAt: number | null = null,
    advancedAt: number | null = null,
    done = false;

  engine.on('unit:upgraded', (unit: any, From: any, To: any, cause: any) =>
    upgraded.push([
      named(From),
      named(To),
      cause?.kind === 'wonder' ? named(cause.Wonder) : cause?.kind ?? 'none',
    ])
  );

  // As the game is restored, before any turn of it is played.
  engine.on('game:loaded', (): void => {
    loadedAt = turns;
    seen.loaded = [workshops(), buildingIt()];
    seen.rules = rulesNow();
  });

  engine.on('turn:start', (): void => {
    if (loadedAt === null || done) {
      return;
    }

    if (advancedAt === null && turns >= loadedAt + 2) {
      seen.played = [workshops(), buildingIt(), workerErrors()];

      // Feudalism makes the Warrior obsolete, with the Pikeman its successor: the owner's Warrior is upgraded at once.
      const [first] = defaultGame.players.entries(),
        research = defaultGame.playerResearch.getByPlayer(first);

      upgraded.length = 0;
      ['BronzeWorking', 'Feudalism'].forEach((advanceName) => {
        if (!research.completed(advance(advanceName))) {
          research.addAdvance(advance(advanceName));
        }
      });

      seen.upgraded = upgraded.some(
        ([from, to, cause]) =>
          from === 'Warrior' &&
          to === 'Pikeman' &&
          cause === 'LeonardosWorkshop'
      );
      advancedAt = turns;
    }

    if (advancedAt !== null && turns >= advancedAt + 2) {
      done = true;
    }
  });

  receivers.get('setOption')!({ name: 'automateLocalPlayer', value: true });
  // Made before the Upgrades plugin, and before Marco Polo's Embassy kept its sightings (#2042): a save made by an older
  //  version, so loaded fixed (`saveRepairs.ts`).
  receivers.get('load')!({
    data: JSON.stringify(saved),
    repair: { name: 'leonardo (fixed)' },
  });

  await until(
    () => done || sent.some(({ channel }) => channel === 'loadFailed')
  );

  expect(
    `${state}: a save made before the plugin loads`,
    sent.find(({ channel }) => channel === 'loadFailed')?.data?.message ?? null,
    null
  );
  expect(
    `${state}: Leonardo’s Workshop stands where it stood, whose it was, and each city building it still is, with its shields`,
    seen.loaded,
    [expected.workshops, expected.buildingIt]
  );
  expect(
    `${state}: its rules are the Upgrades plugin’s now, and civ2-wonder has none of them`,
    seen.rules,
    [true, []]
  );
  expect(
    `${state}: the game plays on, the Wonder standing in the first player's city, where a paid-for build of it completes, and the other city's build of it dropped, as they always were`,
    seen.played,
    [[[home ?? expected.workshops[0]?.[0], 0]], [], []]
  );
  expect(
    `${state}: its rules work: an advance that makes the Warrior obsolete upgrades it, with the Wonder as the cause`,
    seen.upgraded,
    true
  );
  expect(
    `${state}: and the game plays on, without a worker error`,
    [done, workerErrors()],
    [true, []]
  );

  finished = true;

  if (failures.length > 0) {
    process.stderr.write(
      `FAIL ${name} ${state} (${
        failures.length
      } of ${checks})\n  ${failures.join('\n  ')}\n`
    );
    process.exit(1);
  }

  console.log(`PASS ${name} ${state} (${checks} checks)`);
  process.exit(0);
};

// Both states, each loaded in a process of its own.
const loadBoth = (): void => {
  const results = ['building', 'built'].map((state) =>
      spawnSync(process.execPath, [__filename, '--fixture', state], {
        encoding: 'utf8',
      })
    ),
    passed = results.every(({ status }) => status === 0);

  finished = true;

  if (!passed) {
    process.stderr.write(
      `FAIL ${name}\n${results
        .map(({ stdout, stderr }) => `${stdout}${stderr}`)
        .join('\n')}\n`
    );
    process.exit(1);
  }

  console.log(
    `PASS ${name} (${results
      .map(({ stdout }) => stdout.trim().split('\n').pop())
      .join('; ')})`
  );
  process.exit(0);
};

const state = fixture();

if (saving !== -1) {
  save(process.argv[saving + 1]!).catch((error) =>
    fail('the game could not be played', error)
  );
} else if (state === null) {
  loadBoth();
} else {
  load(state).catch((error) => fail('the game could not be played', error));
}
