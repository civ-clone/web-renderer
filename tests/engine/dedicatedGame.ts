// A game on a server (#165): nobody plays at its own page, and everybody in it is somewhere else. Two people and a
//  computer player, through the worker's own `Game`, each part in a process of its own:
//
// - a new game starts with each person in a seat of their own, and each is sent their own game and nobody else's;
// - nobody is sent a copy of the whole game, which holds what their seat may not see, though they ask for one;
// - it goes on past everybody's turn, and waits at the turn of somebody whose connection has gone;
// - its save has both as people, and loads with one of them connected and the other not: the game waits for the one
//   who isn't, and goes on when they come, with nothing loaded again;
// - what isn't a server still refuses a game with nobody at its page.
//
//   --scenario make <out>            set the game up, play two rounds, save to <out>
//   --scenario back <in>             load <in> with the first person connected, and the second coming later
//   --scenario page <in>             load <in> with both somewhere else, where it isn't a server

// Must stay first: it seeds the engine's random source before any engine module evaluates.
import './lib/seed';
import { mkdtempSync, readFileSync, writeFileSync } from 'fs';
import { execFileSync } from 'child_process';
import { join } from 'path';
import { tmpdir } from 'os';
import Game from '@civ-clone/ui-worker-client/Game';
import MandatoryPlayerAction from '@civ-clone/core-player/MandatoryPlayerAction';
import civOnePlugins from './lib/plugins';
import { instance as currentPlayerRegistryInstance } from '@civ-clone/core-player/CurrentPlayerRegistry';
import { instance as playerRegistryInstance } from '@civ-clone/core-player/PlayerRegistry';
import { instance as playerWorldRegistryInstance } from '@civ-clone/core-player-world/PlayerWorldRegistry';
import reconstituteData from '@civ-clone/core-data-client/reconstituteData';
import { playerOf } from '@civ-clone/ui-network/lib/topologyOf';
import { instance as turnInstance } from '@civ-clone/core-turn-based-game/Turn';

const index = process.argv.indexOf('--scenario'),
  [scenario, file] = index === -1 ? [] : process.argv.slice(index + 1);

type Report = {
  failed: string | null;
  // Whose game each person was sent, by who is connected.
  games: { [id: string]: string[] };
  channels: { [id: string]: string[] };
  players: string[];
  turns: number[];
  waits: boolean;
  clients?: unknown;
  refused?: string | null;
};

const play = async (): Promise<void> => {
  const receivers = new Map<string, (data: any, meta?: any) => void>(),
    sent: { channel: string; data: any }[] = [],
    remote: { seat: string; channel: string; data: any }[] = [],
    transport: any = {
      receive: (channel: string, handler: (data: any, meta?: any) => void) => {
        receivers.set(channel, handler);

        return () => receivers.delete(channel);
      },
      receiveOnce: () => () => {},
      reply: () => {},
      request: () => new Promise(() => {}),
      send: (channel: string, data: any) => {
        if (channel === 'remote') {
          const { seat, message } = structuredClone(data);

          remote.push({ seat, ...message });

          // Whatever they are asked to choose (their civilization, as the game starts), they take the first.
          if (message.channel === 'chooseFromList') {
            const [choice] = (reconstituteData(message.data) as any).choices;

            setTimeout(() =>
              say('remote', {
                seat,
                message: { channel: 'chooseFromList', data: choice.id },
              })
            );
          }

          return;
        }

        sent.push({ channel, data: structuredClone(data) });
      },
    },
    report: Report = {
      failed: null,
      games: {},
      channels: {},
      players: [],
      turns: [],
      waits: false,
    },
    say = (channel: string, data: any): void => receivers.get(channel)!(data),
    until = async (done: () => boolean, tries = 3000): Promise<boolean> => {
      for (let i = 0; i < tries && !done(); i++) {
        await new Promise((resolve) => setTimeout(resolve, 10));
      }

      return done();
    },
    has = (channel: string): boolean =>
      sent.some((message) => message.channel === channel),
    current = (): string | null =>
      currentPlayerRegistryInstance.entries()[0]?.id() ?? null,
    finish = (failed: string | null = null): never => {
      report.failed = failed;
      report.refused =
        sent.find(({ channel }) => channel === 'loadFailed')?.data.message ??
        null;
      report.players = playerRegistryInstance.entries().map((p) => p.id());

      ['ann', 'bob'].forEach((id) => {
        const theirs = remote.filter(({ seat }) => seat === id);

        report.games[id] = [
          ...new Set(
            theirs
              .filter(({ channel }) => channel === 'gameData')
              .map(({ data }) => playerOf(data) ?? 'nobody')
          ),
        ];
        report.channels[id] = [
          ...new Set(theirs.map(({ channel }) => channel)),
        ];
      });

      process.stdout.write(JSON.stringify(report) + '\n');
      process.exit(0);
    },
    turnsOf = (seat: string): number =>
      remote.filter(
        (message) => message.seat === seat && message.channel === 'turnStarted'
      ).length,
    // A turn played from somewhere else: no orders for any unit, the first of whatever else is asked, and its end.
    endTurn = async (seat: string, playerId: string): Promise<void> => {
      const player = playerRegistryInstance
          .entries()
          .find((candidate) => candidate.id() === playerId)!,
        handled = (): number =>
          remote.filter(
            (message) =>
              message.seat === seat && message.channel === 'actionHandled'
          ).length,
        act = async (data: { [key: string]: unknown }): Promise<void> => {
          const before = handled();

          say('remote', { seat, message: { channel: 'action', data } });

          if (!(await until(() => handled() > before))) {
            finish(`no answer to ${JSON.stringify(data)}`);
          }
        };

      for (let step = 0; step < 300; step++) {
        const [mandatory] = player
          .actions()
          .filter(
            (action) =>
              action instanceof MandatoryPlayerAction &&
              action.constructor.name !== 'EndTurn'
          );

        if (!mandatory) {
          return act({ name: 'EndTurn' });
        }

        const value: any = mandatory.value(),
          name = mandatory.constructor.name;

        await act(
          name === 'ChooseResearch'
            ? { name, id: value.id(), chosen: value.available()[0].name }
            : name === 'ActiveUnit'
            ? {
                name,
                id: value.id(),
                unitAction: 'NoOrders',
                target: playerWorldRegistryInstance
                  .getByPlayer(player)
                  .getByTile(value.tile())!
                  .id(),
              }
            : finish(`asked for ${name}`)
        );
      }

      finish('the turn never ran out of things to do');
    };

  console.error = console.warn = (): void => {};

  new Game(transport, civOnePlugins, { dedicated: scenario !== 'page' });

  if (scenario === 'make') {
    say('setOption', { name: 'remoteSeats', value: ['ann', 'bob'] });
    Object.entries({
      width: 40,
      height: 25,
      difficulty: 'Chieftain',
      seats: [
        { kind: 'human', name: 'Ann', remote: 'ann' },
        { kind: 'human', name: 'Bob', remote: 'bob' },
        { kind: 'computer' },
      ],
    }).forEach(([name, value]) => say('setOption', { name, value }));
    say('start', null);

    for (let round = 1; round <= 2; round++) {
      for (const seat of ['ann', 'bob']) {
        if (
          !(await until(() => turnsOf(seat) >= round || has('workerError')))
        ) {
          finish(`${seat}'s turn ${round} never came`);
        }

        // Asked for, as a page whose copy has gone wrong asks: there is none to be had.
        say('remote', { seat, message: { channel: 'copy', data: null } });
        report.turns.push(turnInstance.value());

        await endTurn(seat, current()!);
      }
    }

    // Ann's turn has come again. She plays it with Bob gone, and the game waits at his.
    await until(() => turnsOf('ann') >= 3);
    say('remote', { seat: 'bob', gone: true });
    await endTurn('ann', current()!);

    if (!(await until(() => has('passOn')))) {
      finish('the game never waited for Bob');
    }

    say('save', { name: 'on a server' });

    const { data } = sent.find(({ channel }) => channel === 'saveGame')!.data;

    writeFileSync(file, data);
    report.clients = JSON.parse(data).clients;

    finish();
  }

  // Which player is whose, as the server keeps it: the first two of the file's.
  const data = readFileSync(file, 'utf8'),
    [ann, bob] = JSON.parse(data).clients.map((client: any) => client.playerId),
    seats = {
      [ann]: { kind: 'human', name: 'Ann', remote: 'ann' },
      [bob]: { kind: 'human', name: 'Bob', remote: 'bob' },
    };

  // Both seats are said as connected as the load is asked for, so that each is made theirs, and then only who is.
  say('setOption', { name: 'remoteSeats', value: ['ann', 'bob'] });
  say('load', { data, seats });
  say('setOption', { name: 'remoteSeats', value: ['ann'] });

  if (!(await until(() => has('passOn') || has('loadFailed')))) {
    finish('the loaded game never waited for Bob');
  }

  if (has('loadFailed')) {
    finish();
  }

  report.waits = current() === bob && turnsOf('bob') === 0;

  // Bob comes, on a page that knows nothing of the game.
  say('setOption', { name: 'remoteSeats', value: ['ann', 'bob'] });
  say('remote', { seat: 'bob', here: true });

  if (!(await until(() => turnsOf('bob') > 0))) {
    finish('Bob was never given his turn');
  }

  await endTurn('bob', bob);

  if (!(await until(() => turnsOf('ann') > 0))) {
    finish('the game never went on to Ann');
  }

  finish();
};

if (scenario !== undefined) {
  void play();
} else {
  const failures: string[] = [];
  let checks = 0;

  const expect = (what: string, actual: unknown, expected: unknown): void => {
      checks++;

      const [a, e] = [actual, expected].map((value) => JSON.stringify(value));

      if (a !== e) {
        failures.push(`${what}\n    expected: ${e}\n    actual:   ${a}`);
      }
    },
    save = join(mkdtempSync(join(tmpdir(), 'dedicated-')), 'game.json'),
    run = (name: string): Report =>
      JSON.parse(
        execFileSync(process.execPath, [__filename, '--scenario', name, save], {
          encoding: 'utf8',
          maxBuffer: 64 * 1024 * 1024,
        })
          .trim()
          .split('\n')
          .pop()!
      );

  const made = run('make'),
    [ann, bob] = made.players;

  expect('a new game plays through', made.failed, null);
  expect('each person is sent their own game', made.games, {
    ann: [ann],
    bob: [bob],
  });
  expect(
    'nobody is sent a copy of the whole game',
    Object.values(made.channels).some((channels) => channels.includes('copy')),
    false
  );
  expect('the rounds go by', made.turns, [1, 1, 2, 2]);
  expect('the save has both as people', (made.clients as any[]).slice(0, 2), [
    { playerId: ann, kind: 'human', module: 'DataTransferClient', name: 'Ann' },
    { playerId: bob, kind: 'human', module: 'DataTransferClient', name: 'Bob' },
  ]);

  const back = run('back');

  expect('the save plays on', back.failed ?? back.refused, null);
  expect('it waits for the one who is not there', back.waits, true);
  expect('each is sent their own game again', back.games, {
    ann: [ann],
    bob: [bob],
  });

  expect(
    'a page is still refused a game with nobody at it',
    run('page').refused,
    'One of the people in the game has to play at this page, for others to join it.'
  );

  if (failures.length > 0) {
    process.stderr.write(
      `FAIL dedicatedGame: ${failures.length} of ${checks}\n  ${failures.join(
        '\n  '
      )}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS dedicatedGame: ${checks} checks\n`);
}
