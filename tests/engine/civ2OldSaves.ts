// Civ2 saves made by older versions still load and play on: each fixture is loaded through the worker's own load path, as
//  "Load Game" does, and played for `TURNS` turns with a computer player in every seat, the person's too.
//
// The fixtures were made by those versions, through the worker's own receivers as the page drives them, each the start
//  of the 60th turn or later of a game against three computer players, every seat automated:
//  - `civ2-save-2026-12-10.json.gz`, main at ee0c4f196: Civ2 Enhanced, with every one of its rules switched off;
//  - `civ2-save-2026-12-20.json.gz`, main at b876fd0cd: Civ2 Enhanced, with two of its rules switched off.
//
// Checked of each:
//  - it loads without asking to be fixed, with the cities, units and players the file has;
//  - it plays on for that many turns, or to the end of the game, with no error from the worker and nothing written to the
//    console as a warning or an error;
//  - its players between them know more advances than they did;
//  - saved again, it has the rule sets it was loaded with: all of them off, those added since too, if all were (#2432).
//
//   node tools/run-suite.js engine civ2OldSaves
//   node tools/run-suite.js engine civ2OldSaves -- <file>…   (any saves, played the same way)

import './lib/seed';
import { basename, join } from 'path';
import Game from '@civ-clone/ui-worker-client/Game';
import { defaultGame } from '@civ-clone/core-game/defaultGame';
import { instance as engine } from '@civ-clone/core-engine/Engine';
import { gunzipSync } from 'zlib';
import pluginSets from '../../src/js/pluginSets';
import { pluginsFrom } from '@civ-clone/ui-worker-client/Plugins';
import { readFileSync } from 'fs';
import { ruleSetStarts } from '@civ-clone/civ2-enhanced/ruleSetStarts';
import { spawnSync } from 'child_process';

const name = 'civ2OldSaves',
  TURNS = Number(process.env.OLD_SAVE_TURNS ?? 20),
  fixtures = ['civ2-save-2026-12-10', 'civ2-save-2026-12-20'].map((fixture) =>
    join(process.cwd(), 'tests', 'engine', 'fixtures', `${fixture}.json.gz`)
  ),
  one = process.argv.indexOf('--one');

const failures: string[] = [];
let checks = 0,
  finished = false;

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

const play = async (path: string): Promise<void> => {
  const label = basename(path),
    text = gunzipSync(readFileSync(path)).toString('utf8'),
    file = JSON.parse(text),
    complaints: string[] = [],
    complain = (...values: unknown[]): void => {
      complaints.push(
        values
          .map((value) =>
            value instanceof Error ? value.stack : String(value)
          )
          .join(' ')
          .slice(0, 500)
      );
    },
    receivers = new Map<string, (data: any, meta?: any) => void>(),
    sent: { channel: string; data: any }[] = [],
    transport: any = {
      receive: (channel: string, handler: (data: any) => void) => {
        receivers.set(channel, handler);

        return () => {};
      },
      receiveOnce: () => () => {},
      reply: () => {},
      request: () => new Promise(() => {}),
      send: (channel: string, data: any) => {
        if (['loadFailed', 'saveGame', 'workerError'].includes(channel)) {
          sent.push({ channel, data });
        }
      },
    },
    last = (channel: string): any =>
      [...sent].reverse().find((message) => message.channel === channel)?.data,
    holds = () => ({
      cities: defaultGame.cities.length,
      players: defaultGame.players.length,
      units: defaultGame.units.length,
    }),
    advances = (): number =>
      defaultGame.playerResearch
        .entries()
        .reduce((total, research) => total + research.complete().length, 0),
    // Every set that started on in the version it was made with, switched off, and none switched on.
    starts: string[] | undefined =
      ruleSetStarts[file.engine.plugins['@civ-clone/civ2-enhanced']],
    switchedOff = file.ruleSets.choices
      .filter(({ value }: { value: unknown }) => value === false)
      .map(({ id }: { id: string }) => id),
    allOff =
      starts !== undefined &&
      starts.every((id) => switchedOff.includes(id)) &&
      file.ruleSets.choices.length === switchedOff.length,
    inFile = (slot: string): number => file.registries[slot].length;

  console.warn = complain;
  console.error = complain;

  // Each taken there and then: the game is played on in the engine's own time, with no pause for this to look.
  let loaded: ReturnType<typeof holds> | null = null,
    played: ReturnType<typeof holds> | null = null,
    learned = 0,
    from = 0,
    turns = 0,
    known = 0,
    over = false,
    resaved: any = null;

  engine.on('game:loaded', (): void => {
    loaded = holds();
    known = advances();
    from = defaultGame.turn.value();
  });
  engine.on('game:over', (): void => {
    over = true;
  });
  engine.on('turn:start', (): void => {
    if (loaded === null || resaved !== null) {
      return;
    }

    // By the turn's number: a save taken between turns starts the turn it's in again.
    turns = defaultGame.turn.value() - from;

    if (turns >= TURNS) {
      receivers.get('save')!({ name: 'again' });
      resaved = last('saveGame');
      played = holds();
      learned = advances();
    }
  });

  new Game(transport, pluginsFrom(pluginSets as never));

  receivers.get('setOption')!({ name: 'automateLocalPlayer', value: true });
  receivers.get('load')!({ data: text });

  while (resaved === null && !over && last('loadFailed') === undefined) {
    await new Promise((resolve) => setTimeout(resolve, 10));
  }

  expect(`${label}: loads`, last('loadFailed')?.message ?? null, null);
  expect(`${label}: with all it held`, loaded, {
    cities: inFile('cities'),
    players: inFile('players'),
    units: inFile('units'),
  });
  expect(
    `${label}: plays ${TURNS} turns, or to the end of the game`,
    over ? 'over' : turns,
    over ? 'over' : TURNS
  );
  expect(
    `${label}: without an error or a warning`,
    [
      ...new Set([
        ...sent
          .filter(({ channel }) => channel === 'workerError')
          .map(({ data }) => JSON.stringify(data).slice(0, 500)),
        ...complaints,
      ]),
    ],
    []
  );

  if (resaved !== null) {
    expect(`${label}: its players learn`, learned > known, true);
    expect(
      `${label}: and saved again, it has the rule sets it had, those added since off if all of them were (#2432)`,
      JSON.parse(resaved.data).ruleSets,
      {
        choices: allOff
          ? [{ id: 'civ2-enhanced', value: false }]
          : file.ruleSets.choices,
      }
    );
  }

  finished = true;

  if (failures.length > 0) {
    process.stderr.write(
      `FAIL ${name} ${label} (${
        failures.length
      } of ${checks})\n  ${failures.join('\n  ')}\n`
    );
    process.exit(1);
  }

  process.stdout.write(
    `PASS ${label} (${checks} checks): ${JSON.stringify(
      loaded
    )} to ${JSON.stringify(played)}\n`
  );
  process.exit(0);
};

// Each in a process of its own, as a page loads one game into a fresh worker.
const playAll = (): void => {
  const asked = process.argv.slice(2).filter((path) => path.endsWith('.gz')),
    results = (asked.length > 0 ? asked : fixtures).map((path) =>
      spawnSync(process.execPath, [__filename, '--one', path], {
        encoding: 'utf8',
      })
    ),
    output = results
      .map(({ stdout, stderr }) => `${stdout}${stderr}`.trim())
      .join('\n');

  finished = true;

  if (results.some(({ status }) => status !== 0)) {
    process.stderr.write(`FAIL ${name}\n${output}\n`);
    process.exit(1);
  }

  console.log(`PASS ${name} (${results.length} saves)\n${output}`);
  process.exit(0);
};

if (one === -1) {
  playAll();
} else {
  play(process.argv[one + 1]!).catch((error) =>
    fail('the game could not be played', error)
  );
}
