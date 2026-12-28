// A destroyed city's rubble in a real game (#1671), driven through the worker's receivers as the page drives it, where
//  `rubble.ts` tests what's kept of it on its own:
//  1. a new game has none, whatever the game before it left;
//  2. the city's tile is kept with the turn it was destroyed on;
//  3. each turn after, the tile is sent again with its rubble broken down a little further;
//  4. no other tile is sent with any `rubble` at all, in the first data or a patch;
//  5. on its last turn the tile is sent once more, without it;
//  6. a save keeps it, and a second process loads it, sends it with the first data, and goes on breaking it down.
//
//   --scenario save <file>   play, destroy a city, save to <file>, play on
//   --scenario load <file>   load <file>, play a turn

// Must stay first: seeds `Math.random` before any engine module evaluates.
import './lib/seed';
import './lib/spawnedClients';
import { execFileSync } from 'child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import City from '@civ-clone/core-city/City';
import Game from '@civ-clone/ui-worker-client/Game';
import civOnePlugins from './lib/plugins';
import { defaultGame } from '@civ-clone/core-game/defaultGame';
import { instance as engine } from '@civ-clone/core-engine/Engine';
import {
  instance as rubble,
  rubbleLasts,
} from '@civ-clone/ui-worker-client/lib/rubble';
import { instance as turn } from '@civ-clone/core-turn-based-game/Turn';

// What the ruined tile was sent with on one turn: how far broken down, or that it had none.
type Sent = number | 'none';

type SaveReport = {
  // What a game before this one left, once this one had started.
  leftOver: string[];
  // The city's id, its tile, and the turn it went.
  city: string;
  place: string;
  went: number;
  // What was kept of it as it went.
  kept: unknown;
  // What its tile was sent with the turn after, and on its last.
  after: Sent[];
  last: Sent[];
  // How many tiles were sent in full, and those other than the ruined one that had any `rubble`.
  tiles: number;
  others: string[];
};

type LoadReport = {
  // What the save kept, the turn it was loaded on, and what the tile was sent with first and the turn after.
  kept: unknown;
  loaded: number;
  first: Sent[];
  after: Sent[];
  tiles: number;
  others: string[];
};

const scenarioIndex = process.argv.indexOf('--scenario'),
  scenario = scenarioIndex === -1 ? null : process.argv[scenarioIndex + 1],
  file = scenarioIndex === -1 ? null : process.argv[scenarioIndex + 2];

const play = (name: string, path: string): void => {
  const receivers = new Map<string, (data: any, meta?: any) => void>(),
    // Each tile sent in full, the turn it was sent on, and what it said of its rubble.
    sentTiles: { turn: number; place: string; rubble: unknown }[] = [],
    messages: { channel: string; data: any }[] = [],
    collect = (value: any): void => {
      if (typeof value !== 'object' || value === null) {
        return;
      }

      if (value._ === 'PlayerTile') {
        sentTiles.push({
          turn: turn.value(),
          place: `${value.x},${value.y}`,
          rubble: 'rubble' in value ? value.rubble : undefined,
        });
      }

      Object.values(value).forEach(collect);
    },
    transport: any = {
      receive: (channel: string, handler: (data: any, meta?: any) => void) => {
        receivers.set(channel, handler);

        return () => {};
      },
      receiveOnce: () => () => {},
      reply: () => {},
      request: () => new Promise(() => {}),
      send: (channel: string, data: any) => {
        if (['gameData', 'gameDataPatch'].includes(channel)) {
          collect(data);

          return;
        }

        messages.push({ channel, data });
      },
    },
    // `act` as turn `on` starts, or the first after it. The game's turns follow one another with no time between for a
    //  timer to run in, so what's done during it is done from here.
    atTurn = (on: () => number, act: () => void): void => {
      let acted = false;

      engine.on('turn:start', (): void => {
        if (acted || turn.value() < on()) {
          return;
        }

        acted = true;

        try {
          act();
        } catch (error: any) {
          process.stderr.write(`${error?.stack ?? error}\n`);
          process.exit(1);
        }
      });
    },
    finish = (report: SaveReport | LoadReport): never => {
      process.stdout.write(JSON.stringify(report) + '\n');
      process.exit(0);
    },
    // What `tile` was sent with on turn `on`.
    sentOn = (place: string, on: number): Sent[] =>
      sentTiles
        .filter((sent) => sent.place === place && sent.turn === on)
        .map(({ rubble }) =>
          rubble === undefined ? 'none' : (rubble as { broken: number })?.broken
        ),
    othersThan = (place: string): string[] => [
      ...new Set(
        sentTiles
          .filter((sent) => sent.place !== place && sent.rubble !== undefined)
          .map((sent) => sent.place)
      ),
    ],
    set = (option: string, value: unknown): void =>
      receivers.get('setOption')!({ name: option, value });

  // Nothing the game throws is the suite's to hear.
  console.error = () => {};
  console.warn = () => {};

  new Game(transport, civOnePlugins);

  // The person's seat plays itself, so that nobody need answer its choices.
  set('automateLocalPlayer', true);

  if (name === 'load') {
    const data = readFileSync(path, 'utf8'),
      [place] = Object.keys(JSON.parse(data).rubble) as [string],
      loadedOn = (): number => sentTiles[0]?.turn ?? Infinity;

    // The first data is sent as the load ends, which is before any turn starts but the one it was saved on.
    atTurn(
      () => loadedOn() + 2,
      () =>
        finish({
          kept: JSON.parse(data).rubble,
          loaded: loadedOn(),
          first: sentOn(place, loadedOn()).slice(0, 1),
          after: sentOn(place, loadedOn() + 1),
          tiles: sentTiles.length,
          others: othersThan(place),
        })
    );

    receivers.get('load')!({ data });

    return;
  }

  // As a game before this one in the same worker would have left.
  rubble.restore({ '1,1': { city: 'City-old', turn: 1 } });

  let ruined: City,
    place: string,
    leftOver: string[],
    kept: unknown,
    went = Infinity,
    saved = Infinity,
    last = Infinity;

  atTurn(
    () => 3,
    () => {
      leftOver = Object.keys(rubble.toJSON());

      const [us] = defaultGame.players.entries(),
        [capital] = defaultGame.cities.entries(),
        everywhere = capital!.tile().map().entries(),
        site = everywhere.find(
          (tile) =>
            tile.isLand() &&
            defaultGame.units.getByTile(tile).length === 0 &&
            defaultGame.cities
              .entries()
              .every((city: City) => city.tile().distanceFrom(tile) >= 2)
        );

      // The whole map seen, as its own island may be too small for another city.
      defaultGame.playerWorlds.getByPlayer(us!).register(...everywhere);

      if (site === undefined) {
        throw new Error('there is no room for a city');
      }

      ruined = new City(us!, site, 'Ruin', defaultGame.rules);
      place = `${site.x()},${site.y()}`;
      ruined.destroy();
      went = turn.value();
      kept = rubble.toJSON()[place];
    }
  );

  atTurn(
    () => went + 2,
    () => {
      receivers.get('save')!({ name: 'rubble' });

      const message = messages.find(({ channel }) => channel === 'saveGame');

      if (message === undefined) {
        throw new Error('nothing was saved');
      }

      writeFileSync(path, message.data.data);
      saved = turn.value();

      // As though it had gone long enough ago for next turn to be its last.
      last = saved + 1;
      rubble.restore({
        [place]: { city: ruined.id(), turn: last - rubbleLasts(ruined.id()) },
      });
    }
  );

  atTurn(
    () => last + 1,
    () =>
      finish({
        leftOver,
        city: ruined.id(),
        place,
        went,
        kept,
        after: sentOn(place, went + 1),
        last: sentOn(place, last),
        tiles: sentTiles.length,
        others: othersThan(place),
      })
  );

  Object.entries({
    width: 40,
    height: 25,
    difficulty: 'Chieftain',
    seats: [{ kind: 'human' }, { kind: 'computer' }],
  }).forEach(([option, value]) => set(option, value));

  receivers.get('start')!(null);
};

if (scenario !== null) {
  if (!['save', 'load'].includes(scenario) || !file) {
    process.stderr.write(`FAIL rubbleGame: bad scenario '${scenario}'\n`);
    process.exit(1);
  }

  play(scenario, file);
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
      process.stderr.write('FAIL rubbleGame: stopped before the checks ran\n');
      process.exitCode = 1;
    }
  });

  const run = <T>(name: string, path: string): T => {
      try {
        const output = execFileSync(
          process.execPath,
          [process.argv[1]!, '--scenario', name, path],
          {
            encoding: 'utf8',
            env: process.env,
            maxBuffer: 256 * 1024 * 1024,
            timeout: 2 * 60 * 1000,
          }
        );

        return JSON.parse(output.trim().split('\n').slice(-1)[0]!);
      } catch (error) {
        process.stderr.write(
          `FAIL rubbleGame: ${name} did not report\n${
            (error as any)?.stderr || (error as any)?.message || error
          }\n`
        );
        process.exit(1);
      }
    },
    path = join(mkdtempSync(join(tmpdir(), 'rubble-game-')), 'rubble.json'),
    saved = run<SaveReport>('save', path),
    record = { city: saved.city, turn: saved.went },
    lasts = rubbleLasts(saved.city),
    // Every time it was sent, the same: once at least.
    all = (sent: Sent[]): Sent[] => [...new Set(sent)];

  expect('a new game has none of the last one’s', saved.leftOver, []);
  expect('a city destroyed is kept with the turn it went', saved.kept, record);
  expect(
    'its tile is sent the turn after, a turn broken down',
    all(saved.after),
    [1 / lasts]
  );
  expect('and on its last turn, without any', all(saved.last), ['none']);
  expect(
    'every other tile is sent without a word of rubble',
    [saved.tiles > 100, saved.others],
    [true, []]
  );

  const loaded = run<LoadReport>('load', path);

  expect('a save keeps it', loaded.kept, {
    [saved.place]: record,
  });
  expect(
    'the first data has it on its tile, as far broken down as it was',
    [loaded.loaded > saved.went, loaded.first],
    [true, [(loaded.loaded - saved.went) / lasts]]
  );
  expect('and it goes on breaking down', all(loaded.after), [
    (loaded.loaded + 1 - saved.went) / lasts,
  ]);
  expect(
    'with every other tile without a word of it',
    [loaded.tiles > 100, loaded.others],
    [true, []]
  );

  finished = true;

  if (failures.length > 0) {
    process.stderr.write(
      `FAIL rubbleGame (${
        failures.length
      } of ${checks} checks)\n  ${failures.join('\n  ')}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS rubbleGame (${checks} checks)\n`);
  process.exit(0);
}
