// Does a game started as a campaign's chapter stay that chapter: in its save, in the game loaded from it in a fresh
//  worker, in that one's own save, and in the ending the page is sent? Two chapters may be played on one set, so each
//  game here is of the same set with the same seats, and only what the page said as it started tells them apart. A game
//  that is no chapter says nothing of one, in its save or its ending.
//
// Each game is a process of its own:
//
//   --scenario <chapter|none> <file>   that chapter's game: two turns, saved to <file>, then retired from
//   --scenario load <file>             <file> loaded, saved again, then retired from

// Must stay first: seeds `Math.random` before any engine module evaluates.
import './lib/seed';
import './lib/spawnedClients';
import { mkdtempSync, readFileSync, writeFileSync } from 'fs';
import Game from '@civ-clone/ui-worker-client/Game';
import civOnePlugins from './lib/plugins';
import { instance as engine } from '@civ-clone/core-engine/Engine';
import { execFileSync } from 'child_process';
import { join } from 'path';
import { tmpdir } from 'os';

type Report = {
  // Whether the file says anything of a campaign, and what.
  says: boolean;
  campaign: unknown;
  pluginSet: unknown;
  ending: { sent: boolean; says: boolean; campaign: unknown };
  // Whether the option the page gave outlasts the start.
  option: unknown;
  // What the page is sent of it with the game, which leaves out the welcome for one.
  game: unknown;
};

const SEATS = [{ kind: 'human' }, { kind: 'computer' }],
  scenarioIndex = process.argv.indexOf('--scenario'),
  scenario = scenarioIndex === -1 ? null : process.argv[scenarioIndex + 1]!,
  file = scenarioIndex === -1 ? null : process.argv[scenarioIndex + 2]!;

const play = (name: string, path: string): void => {
  const receivers = new Map<string, (data: any, meta?: any) => void>(),
    sent: { channel: string; data: any }[] = [],
    transport: any = {
      receive: (channel: string, handler: (data: any) => void) => {
        receivers.set(channel, handler);

        return () => {};
      },
      receiveOnce: () => () => {},
      reply: () => {},
      request: () => new Promise(() => {}),
      send: (channel: string, data: any) => void sent.push({ channel, data }),
    },
    until = async (done: () => boolean): Promise<boolean> => {
      for (let i = 0; i < 3000; i++) {
        if (done()) {
          return true;
        }

        await new Promise((resolve) => setTimeout(resolve, 10));
      }

      return false;
    },
    last = (channel: string): any =>
      sent.filter((message) => message.channel === channel).pop()?.data;

  let turns = 0;

  engine.on('turn:start', () => void turns++);

  // Nothing the game throws is the suite's to hear.
  console.error = () => {};
  console.warn = () => {};

  new Game(transport, civOnePlugins);

  (async (): Promise<void> => {
    const option = (name: string, value: unknown): void =>
      receivers.get('setOption')!({ name, value });

    // The person's seat plays itself, so that nobody need answer its choices.
    option('automateLocalPlayer', true);

    if (name === 'load') {
      receivers.get('load')!({ data: readFileSync(path, 'utf8') });

      if (
        !(await until(
          () =>
            last('loadFailed') !== undefined ||
            sent.some(
              ({ channel, data }) =>
                channel === 'notification' &&
                typeof data === 'string' &&
                data.startsWith('loaded')
            )
        )) ||
        last('loadFailed') !== undefined
      ) {
        throw new Error(
          `it didn't load: ${JSON.stringify(last('loadFailed') ?? null)}`
        );
      }
    } else {
      Object.entries({
        width: 40,
        height: 25,
        difficulty: 'Chieftain',
        seats: SEATS,
        ...(name === 'none'
          ? {}
          : { campaign: { id: 'fixture-campaign', chapter: name } }),
      }).forEach(([key, value]) => option(key, value));

      receivers.get('start')!(null);

      if (!(await until(() => turns >= 2))) {
        throw new Error('the game never reached its second turn');
      }
    }

    receivers.get('save')!({ name: 'campaign' });

    const data = last('saveGame')?.data;

    if (data === undefined) {
      throw new Error('nothing was saved');
    }

    if (name !== 'load') {
      writeFileSync(path, data);
    }

    receivers.get('retire')!(null);
    await until(() => last('gameOver') !== undefined);

    const saved = JSON.parse(data),
      ending = last('gameOver'),
      // The game as the page is first sent it.
      first = sent.find(({ channel }) => channel === 'gameData')?.data,
      game = first?.objects?.[first?.hierarchy?.['#ref']] ?? first?.hierarchy,
      report: Report = {
        says: 'campaign' in saved,
        campaign: saved.campaign ?? null,
        pluginSet: saved.pluginSet,
        ending: {
          sent: ending !== undefined,
          says: 'campaign' in (ending ?? {}),
          campaign: ending?.campaign ?? null,
        },
        option: engine.option('campaign') ?? null,
        game: game?.campaign ?? null,
      };

    process.stdout.write(`${JSON.stringify(report)}\n`);
    process.exit(0);
  })().catch((error: any): void => {
    process.stderr.write(`${error?.stack ?? error}\n`);
    process.exit(1);
  });
};

if (scenario !== null) {
  play(scenario, file!);
} else {
  const failures: string[] = [],
    directory = mkdtempSync(join(tmpdir(), 'campaign-save-'));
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
      process.stderr.write('FAIL campaignSave: stopped before the checks\n');
      process.exitCode = 1;
    }
  });

  const run = (name: string, path: string): Report => {
    try {
      return JSON.parse(
        execFileSync(
          process.execPath,
          [process.argv[1]!, '--scenario', name, path],
          {
            encoding: 'utf8',
            env: process.env,
            maxBuffer: 256 * 1024 * 1024,
            timeout: 2 * 60 * 1000,
          }
        )
          .trim()
          .split('\n')
          .slice(-1)[0]!
      );
    } catch (error) {
      process.stderr.write(
        `FAIL campaignSave: ${name} did not report\n${
          (error as any)?.stderr || (error as any)?.message || error
        }\n`
      );
      process.exit(1);
    }
  };

  const sets: unknown[] = [];

  ['landing', 'defence'].forEach((chapter): void => {
    const path = join(directory, `${chapter}.json`),
      campaign = { id: 'fixture-campaign', chapter },
      told = {
        says: true,
        campaign,
        ending: { sent: true, says: true, campaign },
        option: null,
        game: campaign,
      },
      started = run(chapter, path),
      loaded = run('load', path),
      of = ({ says, campaign, ending, option, game }: Report) => ({
        says,
        campaign,
        ending,
        option,
        game,
      });

    sets.push(started.pluginSet, loaded.pluginSet);

    expect(
      `the ${chapter} says which chapter it is, in its save and its ending, and the option goes with its start`,
      of(started),
      told
    );
    expect(
      `loaded in a fresh worker, it still does, in both`,
      of(loaded),
      told
    );
  });

  expect('and the two are of one set', new Set(sets).size, 1);

  const path = join(directory, 'none.json'),
    ordinary = {
      says: false,
      campaign: null,
      ending: { sent: true, says: false, campaign: null },
      game: null,
    };

  [run('none', path), run('load', path)].forEach(
    ({ says, campaign, ending, game }, index) =>
      expect(
        `a game that is no chapter says nothing of one${
          index === 0 ? '' : ', loaded'
        }`,
        { says, campaign, ending, game },
        ordinary
      )
  );

  finished = true;

  if (failures.length > 0) {
    process.stderr.write(
      `FAIL campaignSave: ${
        failures.length
      } of ${checks} checks\n  ${failures.join('\n  ')}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS campaignSave (${checks} checks)\n`);
}
