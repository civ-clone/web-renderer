// A game of Civilization IV (#2604) played through the worker as the page plays it, with its set as civ.one loads it and a
//  person's seat played for them: nothing the page is sent, asks for or is told of a turn goes wrong, though these rules
//  have no governments, whose players have civics instead. Then it's saved, and loaded in a process of its own, as "Load
//  Game" does after the page is opened again, and plays on from there. `--turns 200` plays for longer.

// Must stay first: seeds `Math.random` before any engine module evaluates.
import './lib/seed';
import './lib/spawnedClients';
import { mkdtempSync, readFileSync, writeFileSync } from 'fs';
import GameState from '@civ-clone/ui-client/game/GameState';
import { foundReligion } from '@civ-clone/civ4/religion/lib/found';
import { join } from 'path';
import { religionTable } from '@civ-clone/civ4/religion/religionTable';
import { spawnSync } from 'child_process';
import { tmpdir } from 'os';
import Game from '@civ-clone/ui-worker-client/Game';
import DataObject from '@civ-clone/core-data-object/DataObject';
import { defaultGame } from '@civ-clone/core-game/defaultGame';
import { instance as engine } from '@civ-clone/core-engine/Engine';
import pluginSets from '../../src/js/pluginSets';
import { pluginsFrom } from '@civ-clone/ui-worker-client/Plugins';

// As `postMessage` would have it.
const asSent = (data: unknown): any => JSON.parse(JSON.stringify(data));

const turnsAt = process.argv.indexOf('--turns'),
  TURNS = turnsAt === -1 ? 60 : Number(process.argv[turnsAt + 1]),
  failures: string[] = [],
  receivers = new Map<string, (data: any, meta?: any) => void>(),
  sent = new Map<string, number>(),
  last = new Map<string, any>(),
  loading = process.argv.indexOf('--load'),
  replies = new Map<number, unknown>(),
  transport: any = {
    receive: (channel: string, handler: (data: any) => void) => {
      receivers.set(channel, handler);

      return () => {};
    },
    receiveOnce: () => () => {},
    reply: (_channel: string, data: unknown, id: number) =>
      replies.set(id, data),
    request: () => new Promise(() => {}),
    send: (channel: string, data: unknown) => {
      sent.set(channel, (sent.get(channel) ?? 0) + 1);
      last.set(channel, data);

      // What the page makes of it, as `GameSession` does: a ref to something it was never sent is said as an error.
      if (channel === 'gameData') {
        const { hierarchy, objects } = asSent(
          data instanceof DataObject ? data.toPlainObject() : data
        );

        page = new GameState(
          { hierarchy, objects },
          {
            tiles: { queueTile: () => {}, setTiles: () => {} },
          }
        );
      }

      if (channel === 'gameDataPatch' && page !== null) {
        page.applyPatches(asSent(data));
        page.update();
      }

      if (channel === 'workerError') {
        failures.push(`the worker failed: ${JSON.stringify(data)}`);
      }
    },
  };
let page: GameState | null = null,
  finished = false,
  ids = 0,
  turns = 0;

// A run that stops before it reports has checked nothing (#473).
process.on('exit', (code: number): void => {
  if (code === 0 && !finished) {
    process.stderr.write('FAIL civ4Game: stopped before the checks ran\n');
    process.exitCode = 1;
  }
});

// The worker carries on past most errors, and says so here.
console.error = (...what: unknown[]): void => {
  failures.push(
    what
      .map((each) => (each instanceof Error ? each.stack : String(each)))
      .join(' ')
  );
};

const until = async (what: string, done: () => boolean): Promise<void> => {
    for (let i = 0; i < 60000; i++) {
      if (done()) {
        return;
      }

      await new Promise((resolve) => setTimeout(resolve, 10));
    }

    throw new Error(`${what} never came`);
  },
  ask = async (channel: string, data?: unknown): Promise<any> => {
    const id = ++ids;

    receivers.get(channel)!(data, { id });
    await until(channel, () => replies.has(id));

    return replies.get(id);
  };

const report = (what: string): never => {
  finished = true;

  const distinct = [...new Set(failures)];

  distinct.slice(0, 20).forEach((failure) => console.log(`FAIL ${failure}`));
  console.log(
    distinct.length === 0
      ? `PASS civ4Game: ${what}, ${turns} turns`
      : `FAIL civ4Game: ${failures.length} failures, ${distinct.length} of them different`
  );
  process.exit(distinct.length === 0 ? 0 : 1);
};

engine.on('turn:start', (): void => {
  turns++;
});

new Game(transport, pluginsFrom(pluginSets));

/** The game saved in `file` is as it was left, and plays on. */
const playOn = async (file: string): Promise<void> => {
  receivers.get('load')!({ data: readFileSync(file, 'utf8') });
  await until(
    'the loaded game',
    () => turns >= 5 || failures.length > 20 || last.has('loadFailed')
  );

  if (last.has('loadFailed')) {
    failures.push(`it wasn't loaded: ${last.get('loadFailed').message}`);
  }

  report('loaded');
};

(async (): Promise<void> => {
  receivers.get('setOption')!({ name: 'automateLocalPlayer', value: true });

  if (loading !== -1) {
    await playOn(process.argv[loading + 1]!);

    return;
  }

  await ask('choosePluginSet', { id: 'civ4', addOns: ['civilizations'] });

  Object.entries({
    width: 40,
    height: 25,
    difficulty: 'Noble',
    seats: [
      { kind: 'human', civilization: 'Roman' },
      // The add-on's.
      { kind: 'computer', civilization: 'Brazilian' },
      { kind: 'computer' },
    ],
  }).forEach(([name, value]) => receivers.get('setOption')!({ name, value }));

  receivers.get('start')!(null);
  await until('turn 30', () => turns >= 30 || failures.length > 20);

  const player = defaultGame.players
    .entries()
    .find((player) => player.civilization().constructor.name === 'Roman')!;

  // One to take up, which they may not come by themselves.
  foundReligion(player, religionTable[0]!, defaultGame);
  await until(`turn ${TURNS}`, () => turns >= TURNS || failures.length > 20);

  // The computer plays every seat and the barbarians come last, who have none: the page is still heard in every round, or
  //  it couldn't have any of it stopped.
  if (turns > TURNS + 3) {
    failures.push(`nothing was heard from turn ${TURNS} to ${turns}`);
  }

  if (
    !defaultGame.players
      .entries()
      .some((player) => player.civilization().constructor.name === 'Brazilian')
  ) {
    failures.push("the add-on's civilization isn't in the game");
  }

  // What the reports ask for.
  for (const question of [
    'intelligence',
    'civilizationScore',
    'topCities',
    'council',
  ]) {
    await ask(question);
  }

  (
    [
      ['cities were founded', defaultGame.cities.getByPlayer(player).length],
      [
        'advances were learned',
        defaultGame.playerResearch.getByPlayer(player).complete().length - 2,
      ],
      ['the page was sent what changed', sent.get('gameDataPatch') ?? 0],
      ['the page was told of things', sent.get('gameNotification') ?? 0],
    ] as [string, number][]
  )
    .filter(([, count]) => count <= 0)
    .forEach(([what]) => failures.push(`not so: ${what}`));

  // Units are dug in by now, and much else a save has to name.
  receivers.get('save')!({ name: 'civ4Game' });
  await until('the save', () => last.has('saveGame'));

  const file = join(mkdtempSync(join(tmpdir(), 'civ4-game-')), 'save.json');

  writeFileSync(file, last.get('saveGame').data);

  const { status, stdout, stderr } = spawnSync(
    process.execPath,
    [process.argv[1]!, '--load', file],
    { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: 3 * 60 * 1000 }
  );

  if (status !== 0) {
    failures.push(
      `the saved game didn't play on: ${(stdout + stderr).slice(-2000)}`
    );
  }

  report('played');
})().catch((error) => {
  console.log(`FAIL civ4Game: ${error?.stack ?? error}`);
  process.exit(1);
});
