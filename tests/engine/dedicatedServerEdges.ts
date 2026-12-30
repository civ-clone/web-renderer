// What a page or anybody else can throw at the server for games between people (#165), which every game on it is on: none
//  of it may stop the server. The game's process is a stand-in that does nothing, so this is quick; `dedicatedServer`
//  plays real ones.
import { ChildProcess, fork } from 'child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  writeFileSync,
} from 'fs';
import serve, { countedAs } from '../../src/js/server/serve';
import type { AddressInfo } from 'net';
import Rooms, { NotNow } from '../../src/js/server/Rooms';
import Store, { nameOf } from '../../src/js/server/Store';
import { WebSocket } from 'ws';
import { connect } from 'net';
import { join } from 'path';
import {
  joinSeated,
  joinServer,
  seatKey,
} from '@civ-clone/ui-network/joinServer';
import { readServerLink } from '@civ-clone/ui-network/lib/serverLink';
import { refusalIn } from '@civ-clone/ui-network/lib/refusals';
import { randomBytes } from 'crypto';
import askGame, { NoAnswer } from '../../src/js/server/askGame';
import { readSetup } from '../../src/js/server/setup';
import { tmpdir } from 'os';

const failures: string[] = [];
let checks = 0;

const expect = (what: string, actual: unknown, expected: unknown): void => {
    checks++;

    const [a, e] = [actual, expected].map((value) => JSON.stringify(value));

    if (a !== e) {
      failures.push(`${what}\n    expected: ${e}\n    actual:   ${a}`);
    }
  },
  wait = (ms: number): Promise<void> =>
    new Promise((resolve) => setTimeout(resolve, ms)),
  until = async (what: string, done: () => boolean): Promise<void> => {
    for (let i = 0; i < 600; i++) {
      if (done()) {
        return;
      }

      await wait(50);
    }

    throw new Error(`never: ${what}`);
  };

const directory = mkdtempSync(join(tmpdir(), 'dedicated-edges-')),
  stub = join(directory, 'game.js'),
  children: ChildProcess[] = [],
  told: string[] = [],
  loads: string[] = [],
  KEY = 'the key to make a room with';

writeFileSync(join(directory, 'index.html'), 'the page');
mkdirSync(join(directory, 'dist'));
writeFileSync(join(directory, 'dist', 'large.js'), 'x'.repeat(8_000_000));
writeFileSync(
  stub,
  // Says what it is told that matters here, and does none of it: what a game would say, it is given to say, once with
  //  its last breath.
  `let asked; process.on('message', (message) => {
    if (message.ping) {
      process.send({ pong: message.ping });
      return;
    }
    if (message.channel === 'save') asked = message.data.name;
    if (message.channel === 'load') process.send({ load: message.data.data });
    if (message.say) {
      if (message.say.channel === 'saveGame') message.say.data.name ??= asked;
      process.send(message.say, () => message.last && process.kill(process.pid, 'SIGKILL'));
      return;
    }
    const said = JSON.stringify(message);
    ['"start"', '"save"', '"load"', 'choosePluginSet'].filter((what) => said.includes(what)).forEach((stub) => process.send({ stub }));
  }); process.on('disconnect', () => process.exit(0)); process.send({ channel: 'ready' });`
);

const run = async (): Promise<void> => {
  // What a server that stopped half-way through a write left.
  const orphan = join(directory, 'data', `${'a'.repeat(32)}.json.new`);

  mkdirSync(join(directory, 'data'));
  writeFileSync(orphan, '{');

  const disk = new Store(join(directory, 'data')),
    rooms = new Rooms(disk, {
      heap: 64,
      games: 2,
      rooms: 20,
      emptyFor: 60000,
      idleFor: 60000,
      stuckFor: 60000,
      forgetAfter: 60 * 60 * 1000,
      placeKept: 500,
      choosingKept: 1000,
      // The stub knows of no games: `dedicatedServer` asks the real one.
      settle: async ({ people, computers = 0, set, addOns }) => ({
        people,
        computers,
        ...(set === undefined ? {} : { set, addOns: addOns ?? [] }),
        options: {},
      }),
      start: () => {
        const child = fork(stub, [], { serialization: 'advanced' });

        children.push(child);
        child.on('message', ({ stub, load }: any) => {
          stub && told.push(stub);
          load && loads.push(load);
        });

        return child;
      },
    }),
    server = serve(
      rooms,
      {
        address: 'http://localhost',
        connections: 100,
        createKey: KEY,
        origins: [],
        page: directory,
        perAddress: 6,
        proxied: false,
      },
      'one',
      { stillFor: 1500, mostRequests: 24 }
    );

  await new Promise<void>((resolve) =>
    server.listen(0, '127.0.0.1', () => resolve())
  );

  const { port } = server.address() as AddressInfo,
    raw = (line: string): Promise<string> =>
      new Promise((resolve) => {
        const socket = connect(port, '127.0.0.1', () =>
          socket.write(`${line}\r\nHost: x\r\nConnection: close\r\n\r\n`)
        );
        let said = '';

        socket.on('data', (data) => (said += data));
        socket.on('error', () => resolve('error'));
        socket.on('close', () => resolve(said.split('\r\n')[0]!));
      }),
    make = async (people: number, more: object = {}): Promise<string> => {
      const response = await fetch(`http://127.0.0.1:${port}/rooms`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${KEY}` },
        body: JSON.stringify({ people, computers: 1, ...more }),
      });

      return readServerLink(((await response.json()) as any).link)!.room;
    },
    Socket: any = class extends WebSocket {
      constructor(address: string) {
        super(address, { origin: 'http://localhost' });
      }
    },
    enter = (room: string, key: string) =>
      joinServer(
        { server: `ws://127.0.0.1:${port}/play`, room },
        {
          key: key.padEnd(24, '-'),
          version: 'one',
          WebSocket: Socket,
          triedFor: 0,
          refused: new Map(),
        }
      ),
    refusal = (joining: Promise<unknown>): Promise<unknown> =>
      joining.then(
        () => 'let in',
        (error) => refusalIn(error) ?? 'not reached'
      );

  // Addresses that aren't any.
  for (const path of [
    '//',
    '///',
    'http://[',
    '/%',
    '/%00',
    '/../../etc/passwd',
  ]) {
    expect(
      `${path} is answered`,
      /^HTTP\/1\.1 (200|400|404) /.test(await raw(`GET ${path} HTTP/1.1`)),
      true
    );
  }

  // A message nested as deep as fits, after enough of them to have it read at all.
  const deep = (levels: number): string =>
      '['.repeat(levels) + ']'.repeat(levels),
    first = await make(2);

  for (const levels of [42, 1000, 3000, 5000, 8000, 30000]) {
    const socket = new Socket(`ws://127.0.0.1:${port}/play`);
    let code = 0;

    socket.on('close', (closed: number) => (code = closed));
    await new Promise((resolve) => socket.on('open', resolve));
    socket.send(
      JSON.stringify({
        room: first,
        key: 'deep'.padEnd(24, '-'),
        version: 'one',
      })
    );
    await new Promise((resolve) => socket.once('message', resolve));

    socket.send(JSON.stringify({ hello: true }));
    socket.send(deep(levels));
    await until(
      `a message ${levels} deep closes its connection`,
      () => code !== 0
    );
    expect(`${levels} deep is refused`, code, 1007);
  }

  // More than a page has to say.
  const talker = new Socket(`ws://127.0.0.1:${port}/play`);
  let silenced = 0;

  talker.on('close', (code: number) => (silenced = code));
  await new Promise((resolve) => talker.on('open', resolve));
  talker.send(
    JSON.stringify({
      room: first,
      key: 'talker'.padEnd(24, '-'),
      version: 'one',
    })
  );
  await new Promise((resolve) => talker.once('message', resolve));

  for (let i = 0; i < 12; i++) {
    talker.send(JSON.stringify('x'.repeat(60000)));
  }

  await until('it is let go', () => silenced !== 0);
  expect('for sending too much', silenced, 1008);

  // A place given up before the game starts is somebody else's.
  await wait(800);

  const room = await make(2),
    ann = await enter(room, 'ann'),
    gone = await enter(room, 'gone');

  expect(
    'a room for two is full with two',
    await refusal(enter(room, 'bob')),
    'full'
  );
  gone.close();
  await wait(800);
  expect(
    'and has a place once one has gone',
    await refusal(enter(room, 'bob')),
    'let in'
  );
  ann.close();

  // Once it has started, while they choose who to play as, a place is its player's whether they are here or not.
  const both = async (into: string): Promise<{ close(): void }[]> => {
      const pipes = await Promise.all(
        ['ann', 'bob'].map((key) => enter(into, key))
      );

      pipes.forEach((pipe, index) =>
        pipe.send({ hello: true, name: ['ann', 'bob'][index] })
      );

      return pipes;
    },
    ending = async (): Promise<void> => {
      const child = children.at(-1)!;

      child.kill('SIGKILL');
      await until('its process ends', () => child.signalCode !== null);
    };

  await wait(300);
  await ending();
  await wait(300);
  told.length = 0;

  const started = await make(2),
    [anns, bobs] = await both(started);

  await until('it is told to start', () => told.includes('"start"'));
  anns!.close();
  await wait(800);
  expect(
    'nobody else has the place of somebody away as they choose',
    await refusal(enter(started, 'carl')),
    'full'
  );

  const back = await enter(started, 'ann');

  expect('who have it when they are back', back !== null, true);

  // It stops with nothing saved: the places are for whoever comes, once those who had them have had time to.
  back.close();
  bobs!.close();
  await ending();
  await wait(800);
  expect(
    'a game that stops before its first save has places again',
    [
      await refusal(enter(started, 'carl')),
      await refusal(enter(started, 'dee')),
    ],
    ['let in', 'let in']
  );
  await wait(300);
  await ending();

  // Its process ends as its rules are loaded: unlucky once, and not broken.
  told.length = 0;

  const ruled = await make(2, { set: 'civ2', addOns: [] });

  await both(ruled);
  await until('it is told its rules', () => told.includes('choosePluginSet'));
  await ending();
  await wait(300);
  expect(
    'a game that stops as its rules are loaded can be opened again',
    await refusal(enter(ruled, 'ann')),
    'let in'
  );
  await wait(300);
  await ending();
  await wait(300);

  // Gone, back, and gone again: a place is kept from the last time.
  const blinks = await make(2),
    steady = await enter(blinks, 'ann');

  (await enter(blinks, 'bob')).close();
  await wait(300);
  (await enter(blinks, 'bob')).close();
  await wait(300);
  expect(
    'a place is kept from when somebody was last here',
    await refusal(enter(blinks, 'carl')),
    'full'
  );
  steady.close();
  await wait(100);
  await ending();
  await wait(100);

  // Put away as they choose who to play as, and somebody back before its process has ended.
  told.length = 0;

  const slow = await make(2),
    slowly = await both(slow);

  await until('it starts', () => told.includes('"start"'));
  slowly.forEach((pipe) => pipe.close());
  await wait(300);

  const dying = children.at(-1)!,
    kill = dying.kill.bind(dying);
  let asked = false;

  dying.kill = (signal): boolean => {
    asked = true;
    setTimeout(() => kill(signal), 500);

    return true;
  };
  rooms.tend(Date.now() + 61000);
  await until('it is to end', () => asked);
  await refusal(enter(slow, 'ann'));
  await until('it has ended', () => dying.signalCode !== null);
  await wait(300);
  told.length = 0;
  await both(slow);
  await until('it starts again from nothing', () => told.includes('"start"'));
  expect('and is told of no save', told.includes('"load"'), false);
  await ending();
  await wait(300);

  // Everybody goes as they choose: it doesn't play on without them.
  told.length = 0;

  const left = await make(2),
    leaving = await both(left);

  await until('it starts for them', () => told.includes('"start"'));
  leaving.forEach((pipe) => pipe.close());

  const alone = children.at(-1)!;

  await until('it is ended', () => alone.signalCode !== null);
  await wait(800);
  expect(
    'a game nobody has had a turn in ends with nobody in it',
    [await refusal(enter(left, 'carl')), await refusal(enter(left, 'dee'))],
    ['let in', 'let in']
  );
  await wait(300);
  await ending();
  await wait(300);

  // Its process ends while its first save is on its way to the disk.
  told.length = 0;

  const saved = await make(2),
    seats = ['ann', 'bob'].map((key) => nameOf(saved, key.padEnd(24, '-')));

  await both(saved);
  await until('it starts too', () => told.includes('"start"'));
  // Only one of them has been sent their game: whose the other is, the save says.
  [
    { channel: 'gameData', data: { hierarchy: { player: { id: 'one' } } } },
    { channel: 'turnStarted' },
  ].forEach((message) =>
    children.at(-1)!.send({
      say: { channel: 'remote', data: { seat: seats[0], message } },
    })
  );
  await until('it is asked for a save', () => told.includes('"save"'));
  children.at(-1)!.send({
    say: {
      channel: 'saveGame',
      data: {
        data: JSON.stringify({
          clients: ['one', 'two'].map((playerId) => ({
            playerId,
            kind: 'human',
          })),
          // Long enough in the packing for the process to be gone first.
          filler: randomBytes(6_000_000).toString('base64'),
        }),
      },
    },
    last: true,
  });

  const store = new Store(join(directory, 'data'));

  await until('it is saved', () => store.saved(nameOf(saved)));
  await wait(300);
  expect(
    'a save that outlives its process is still theirs',
    Object.values(store.read(nameOf(saved))!.players).sort(),
    ['one', 'two']
  );
  expect('and nobody else’s', await refusal(enter(saved, 'carl')), 'full');
  await enter(saved, 'ann');
  await until('and is put back', () => told.includes('"load"'));
  await ending();

  // A link can name any server: none is told the key that a player has to a room on another.
  const kept: { [name: string]: string } = {};

  Object.defineProperty(globalThis, 'navigator', {
    value: {},
    configurable: true,
  });
  Object.defineProperty(globalThis, 'localStorage', {
    value: {
      getItem: (name: string) => kept[name] ?? null,
      setItem: (name: string, value: string) => void (kept[name] = value),
    },
    configurable: true,
  });

  const [here, hereAgain, elsewhere] = [
    await seatKey({ server: 'wss://here.example/play', room: first }),
    await seatKey({ server: 'wss://here.example/play', room: first }),
    await seatKey({ server: 'wss://elsewhere.example/play', room: first }),
  ];

  expect('a player has one key to a room', here === hereAgain, true);
  expect('and another to it elsewhere', here === elsewhere, false);

  told.length = 0;

  const seated = await make(2),
    sitting = await both(seated);

  await until('it starts for the two', () => told.includes('"start"'));

  // Two tabs of one browser: the second loaded again once the first is closed is still the second's player.
  const locked = new Set<string>(),
    tab = (
      link = { server: 'wss://here.example/play', room: first }
    ): {
      open: () => Promise<string>;
      join: (key: string) => Promise<unknown>;
      close: () => void;
    } => {
      const session: { [name: string]: string } = {},
        holds: string[] = [];

      return {
        open: () => {
          Object.defineProperty(globalThis, 'sessionStorage', {
            value: {
              getItem: (name: string) => session[name] ?? null,
              setItem: (name: string, value: string) =>
                void (session[name] = value),
              removeItem: (name: string) => void delete session[name],
            },
            configurable: true,
          });
          Object.defineProperty(globalThis, 'navigator', {
            value: {
              locks: {
                request: async (
                  name: string,
                  options: unknown,
                  given: (lock: object | null) => unknown
                ): Promise<void> => {
                  if (locked.has(name)) {
                    given(null);

                    return;
                  }

                  locked.add(name);
                  holds.push(name);
                  given({});
                },
              },
            },
            configurable: true,
          });

          return seatKey(link);
        },
        join: (key) =>
          refusal(
            joinSeated(link, {
              key,
              version: 'one',
              WebSocket: Socket,
              triedFor: 0,
              refused: new Map(),
            })
          ),
        close: () => holds.splice(0).forEach((name) => locked.delete(name)),
      };
    },
    // A game that has started, for Ann and Bob: this browser has Ann's key.
    link = { server: `ws://127.0.0.1:${port}/play`, room: seated },
    [annKey, bobKey] = ['ann', 'bob'].map((name) => name.padEnd(24, '-')),
    [one, two] = [tab(link), tab(link)],
    place = `civ.one.network.seat.${new URL(link.server).origin}.${seated}`;

  kept[`${place}.0`] = annKey!;

  const ofOne = await one.open(),
    turnedAway = await two.join(await two.open());

  one.close();
  two.close();

  expect(
    'a tab turned away while another has the seat gets it once that is closed',
    [ofOne === annKey, turnedAway, (await two.open()) === annKey],
    [true, 'full', true]
  );

  two.close();
  kept[`${place}.1`] = bobKey!;
  await one.open();

  const second = await two.open(),
    letIn = await two.join(second);

  one.close();
  two.close();

  expect(
    'and one let in is the player it was once loaded again, though the other’s seat is free',
    [second === bobKey, letIn, (await two.open()) === bobKey],
    [true, 'let in', true]
  );

  two.close();

  sitting.forEach((pipe) => pipe.close());
  await ending();
  await wait(300);

  // Gone and back as they choose, and gone again: they have as long to come back as from the last time.
  told.length = 0;

  const returns = await make(2),
    leavingFirst = await both(returns);

  await until('it starts for those who return', () => told.includes('"start"'));

  const choosing = children.at(-1)!;

  leavingFirst.forEach((pipe) => pipe.close());
  await wait(600);

  const again = await enter(returns, 'ann');

  await wait(100);
  again.close();
  await wait(600);
  expect(
    'those who come back as they choose, and go again, have as long again',
    choosing.signalCode,
    null
  );
  await until('and no longer', () => choosing.signalCode !== null);
  await wait(300);

  // A civilization destroyed is no end to a game that goes on, and what a save needs beside it is written first.
  told.length = 0;

  const played = await make(2),
    [plays, watches] = await both(played),
    of = ['ann', 'bob'].map((key) => nameOf(played, key.padEnd(24, '-'))),
    game = (): ChildProcess => children.at(-1)!,
    toSeat = (seat: number, message: object): void =>
      void game().send({
        say: { channel: 'remote', data: { seat: of[seat], message } },
      }),
    saveIt = (): void =>
      void game().send({
        say: {
          channel: 'saveGame',
          data: {
            data: JSON.stringify({
              clients: ['one', 'two'].map((playerId) => ({
                playerId,
                kind: 'human',
              })),
            }),
          },
        },
      }),
    saves = (): number => told.filter((what) => what === '"save"').length,
    write = disk.write.bind(disk);
  let refusing = false,
    refusedOnce = false;

  await until('it starts for the last two', () => told.includes('"start"'));
  toSeat(0, {
    channel: 'gameData',
    data: { hierarchy: { player: { id: 'one' } } },
  });
  toSeat(0, { channel: 'turnStarted' });
  await until('it is asked for its first save', () => saves() === 1);
  disk.write = (name, record): void => {
    if (refusing) {
      refusedOnce = true;

      throw new Error('the disk is full, as it is here on purpose');
    }

    write(name, record);
  };
  // The answer to one that was given up on.
  game().send({
    say: { channel: 'saveGame', data: { name: 'A game before', data: '{}' } },
  });
  await wait(200);
  expect(
    'a save asked for longer ago isn’t taken for this one',
    disk.saved(nameOf(played)),
    false
  );
  refusing = true;
  saveIt();
  await until('whose is whose is to be written', () => refusedOnce);
  await wait(200);
  expect(
    'a save isn’t kept before whose is whose in it is',
    disk.saved(nameOf(played)),
    false
  );
  refusing = false;
  toSeat(0, { channel: 'turnStarted' });
  await until('it is asked again', () => saves() === 2);
  saveIt();
  await until('and it is kept then', () => disk.saved(nameOf(played)));
  expect(
    'with everybody in it',
    Object.values(disk.read(nameOf(played))!.players).sort(),
    ['one', 'two']
  );

  watches!.close();
  await wait(200);
  toSeat(0, { channel: 'turnEnded' });
  toSeat(0, { channel: 'gameOver', data: { goesOn: true } });
  await wait(300);
  expect('a defeat the game goes on after is no time to save', saves(), 2);
  toSeat(0, { channel: 'gameOver', data: {} });
  await until('its own ending is', () => saves() === 3);
  saveIt();
  await wait(200);
  plays!.close();
  await ending();
  await wait(300);

  // Rooms of its own, which don't wait long, with nobody's network between: what a room does about its game.
  const start = (): ChildProcess => {
      const child = fork(stub, [], { serialization: 'advanced' });

      children.push(child);
      child.on('message', ({ stub, load }: any) => {
        stub && told.push(stub);
        load && loads.push(load);
      });

      return child;
    },
    disk2 = new Store(join(directory, 'more')),
    rooms2 = new Rooms(disk2, {
      heap: 64,
      games: 9,
      rooms: 20,
      emptyFor: 60000,
      idleFor: 60000,
      stuckFor: 600,
      forgetAfter: 60 * 60 * 1000,
      start,
    }),
    // A page of `key`'s, and why it was let go, if it was.
    page = (
      room: string,
      key: string
    ): { why: () => string; say(message: unknown): void; close(): void } => {
      const messages: ((message: unknown) => void)[] = [],
        closes: (() => void)[] = [],
        shut = (): void => closes.splice(0).forEach((handler) => handler());
      let why = '';

      why =
        rooms2.enter(room, key, (id) => ({
          id,
          send: () => {},
          buffered: () => 0,
          onMessage: (handler) => {
            messages.push(handler);

            // Said once the host's part of the game listens too.
            if (messages.length === 2) {
              queueMicrotask(() =>
                messages.forEach((heard) => heard({ hello: true, name: key }))
              );
            }
          },
          onClose: (handler) => void closes.push(handler),
          onState: () => {},
          close: shut,
          refuse: (refusal) => {
            why = refusal;
            shut();
          },
        })) ?? '';

      return {
        why: () => why,
        say: (message) => messages.forEach((heard) => heard(message)),
        close: shut,
      };
    },
    says = (message: object): void =>
      void children.at(-1)!.send({ say: message }),
    seatSays = (room: string, key: string, message: object): void =>
      says({ channel: 'remote', data: { seat: nameOf(room, key), message } }),
    savesAs = (players: string[], turn: number): void =>
      says({
        channel: 'saveGame',
        data: {
          data: JSON.stringify({
            turn,
            clients: ['one', 'two'].map((playerId) => ({
              playerId,
              kind: 'human',
            })),
            registries: { players },
          }),
        },
      }),
    // A game for Ann and Bob, both here, at Ann's turn and saved with `players` still in it.
    playing = async (players: string[]) => {
      told.length = 0;

      const key = rooms2.make({ people: 2, computers: 1, options: {} }),
        pages = [page(key, 'ann'), page(key, 'bob')];

      await until('a game of its own starts', () => told.includes('"start"'));
      seatSays(key, 'ann', {
        channel: 'gameData',
        data: { hierarchy: { player: { id: 'one' } } },
      });
      seatSays(key, 'ann', { channel: 'turnStarted' });
      await until('its save is asked for', () => saves() === 1);
      savesAs(players, 1);
      await until('and kept', () => disk2.saved(nameOf(key)));
      await wait(100);

      return { key, pages, child: children.at(-1)! };
    };

  // Its turns stop, though its process still answers.
  const stops = await playing(['one', 'two']);

  seatSays(stops.key, 'ann', { channel: 'turnEnded' });
  await wait(1200);
  expect(
    'a computer’s turn that is only long is left alone while somebody is here',
    stops.child.signalCode,
    null
  );
  says({ channel: 'workerError', data: { message: 'on purpose' } });
  await until(
    'one that has failed is ended',
    () => stops.child.signalCode !== null
  );
  await wait(100);
  expect(
    'and its pages connect again by themselves, to the game as it was saved',
    [stops.pages.map(({ why }) => why()), disk2.saved(nameOf(stops.key))],
    [['', ''], true]
  );

  // A computer's turn that has waited a long time for what somebody answers, and they load their page again.
  const asks = await playing(['one', 'two']);

  asks.pages[1]!.close();
  asks.pages[0]!.say({ channel: 'nothing in particular', data: null });
  seatSays(asks.key, 'ann', { channel: 'turnEnded' });
  await wait(1000);
  asks.pages[0]!.close();
  await wait(400);
  expect(
    'a page that is loaded again after a long wait finds its game going on',
    asks.child.signalCode,
    null
  );

  const reloaded = page(asks.key, 'ann');

  await wait(400);
  expect(
    'and stays in it',
    [asks.child.signalCode, reloaded.why()],
    [null, '']
  );
  reloaded.close();
  await until(
    'with nobody there for long, it is ended',
    () => asks.child.signalCode !== null
  );

  // Everybody in it destroyed: there is nothing to put back.
  const over = await playing([]);

  over.child.kill('SIGKILL');
  await wait(200);
  told.length = 0;

  for (let time = 1; time <= 3; time++) {
    const late = page(over.key, 'ann');

    await until('they are told each time', () => late.why() !== '');
    expect(`and why, time ${time}`, late.why(), 'out');
    await wait(200);
  }

  expect(
    'with nothing loaded, or left running',
    [told.includes('"load"'), children.at(-1)!.signalCode],
    [false, 'SIGKILL']
  );

  // Somebody whose civilization was destroyed, once the game has been put back.
  const without = await playing(['one']);

  without.child.kill('SIGKILL');
  await until('that game ends', () => without.child.signalCode !== null);
  await wait(100);
  told.length = 0;

  const [annsPage, bobsPage] = [
    page(without.key, 'ann'),
    page(without.key, 'bob'),
  ];

  await until('it is put back without them', () => told.includes('"load"'));
  await until('and they are told', () => bobsPage.why() !== '');
  expect(
    'that they are out of it, and the other isn’t',
    [annsPage.why(), bobsPage.why()],
    ['', 'out']
  );
  annsPage.close();
  children.at(-1)!.kill('SIGKILL');
  await wait(200);

  // A save that ends the process as it is put back, saying nothing.
  const deadly = await playing(['one', 'two']);

  seatSays(deadly.key, 'ann', { channel: 'turnStarted' });
  await until('its second save is asked for', () => saves() === 2);
  savesAs(['one', 'two'], 2);
  await until('and there are two', () => disk2.saved(nameOf(deadly.key), 1));
  await wait(100);
  deadly.child.kill('SIGKILL');
  await wait(200);
  loads.length = 0;

  for (let time = 1; time <= 3; time++) {
    page(deadly.key, 'ann');
    await until(`it is put back, time ${time}`, () => loads.length === time);

    if (time < 3) {
      children.at(-1)!.kill('SIGKILL');
      await wait(200);
    }
  }

  expect(
    'after ending twice as it loads, a game is put back from the save before',
    loads.map((data) => JSON.parse(data).turn),
    [2, 2, 1]
  );
  told.length = 0;
  says({ channel: 'notification', data: 'loaded A game' });
  seatSays(deadly.key, 'ann', { channel: 'turnStarted' });
  await until('it goes on, and is saved', () => saves() === 1);
  savesAs(['one', 'two'], 3);
  await wait(300);

  const turnOf = async (from: number): Promise<number | null> => {
    const found = await disk2.load(nameOf(deadly.key), from);

    return found === null ? null : JSON.parse(found.data).turn;
  };

  expect(
    'in place of the one that didn’t load, and not of the one that did',
    [await turnOf(0), await turnOf(1)],
    [3, 1]
  );
  expect(
    'which is put aside',
    existsSync(join(directory, 'more', `${nameOf(deadly.key)}.failed.gz`)),
    true
  );

  // Its process ends as the server stops, with its save still on its way to a slow disk.
  const lastly = await playing(['one', 'two']),
    keep = disk2.save.bind(disk2);
  let writing = false,
    written = false;

  disk2.save = async (...save): Promise<void> => {
    writing = true;
    await wait(700);
    await keep(...save);
    written = true;
  };
  seatSays(lastly.key, 'ann', { channel: 'turnStarted' });
  await until('its last save is asked for', () => saves() === 2);
  savesAs(['one', 'two'], 2);
  await until('and is being written', () => writing);
  seatSays(lastly.key, 'ann', { channel: 'turnEnded' });
  await wait(100);

  const closing = rooms2.close();

  await wait(100);
  lastly.child.kill('SIGKILL');
  await closing;
  expect('the server waits for a save being written', written, true);

  // A file that can't be removed.

  const forget = disk2.forget.bind(disk2);
  let tried = 0;

  disk2.forget = (): void => {
    tried++;

    throw new Error('it can’t be removed, on purpose');
  };
  rooms2.tend(Date.now() + 2 * 60 * 60 * 1000);
  expect('a room that can’t be removed stops nothing', tried, 6);
  disk2.forget = forget;

  // Nothing of a room that is forgotten is left, nor of a write that never finished.
  expect(
    'what a stopped write left is cleared away',
    existsSync(orphan),
    false
  );

  const oldName = 'b'.repeat(32),
    ofOld = (): string[] =>
      readdirSync(join(directory, 'data')).filter((file) =>
        file.startsWith(oldName)
      );

  [
    'json',
    'json.new',
    'save.gz',
    'save.gz.new',
    'before.gz',
    'failed.gz',
  ].forEach((what) =>
    writeFileSync(join(directory, 'data', `${oldName}.${what}`), 'x')
  );
  expect('a room has all of these', ofOld().length, 6);
  disk.forget(oldName);
  expect('and none once it is forgotten', ofOld(), []);

  {
    // What can't be right whatever the game is said before any game is asked.
    expect('a game has a usual setup', readSetup({ people: 2 }), {
      people: 2,
      earth: false,
      world: {},
    });

    const wrong = (asked: object): string => {
      try {
        readSetup({ people: 2, ...asked });
      } catch (error) {
        return (error as Error).message;
      }

      return 'let through';
    };

    expect(
      'what is wrong with a setup is said',
      [
        wrong({ topology: 'triangles' }),
        wrong({ computers: -1 }),
        wrong({ width: 40 }),
        wrong({ width: 40, height: 40, size: 'large' }),
        wrong({ width: 40, height: 40, earth: true }),
        wrong({ earth: true, world: { climate: 'wet' } }),
        wrong({ world: { climate: ['wet'] } }),
        wrong({ map: '4d' }),
      ],
      [
        'topology: one of square, staggered-iso, hex-odd-r.',
        'computers: a whole number from 0 to 40.',
        'width and height: both, or neither.',
        'size: a name, or else a width and a height.',
        'width and height: not for Earth, which has a size instead.',
        'world: not for Earth, whose land is its own.',
        'world: each choice about the world and its value.',
        'map: 2d or 3d.',
      ]
    );

    // A game's process that is asked what there is, and never says, or ends.
    const silent = (code: string, within: number): Promise<string> => {
      const file = join(directory, `silent-${within}.js`);

      writeFileSync(file, code);

      let child: ChildProcess | null = null;

      return askGame(
        () => (child = fork(file, [], { serialization: 'advanced' })),
        () => new Promise(() => {}),
        within
      )
        .then(
          () => 'answered',
          (error) => `${error instanceof NoAnswer ? 'no answer' : error}`
        )
        .then(async (said) => {
          await until(
            'its process has ended',
            () => child!.signalCode !== null || child!.exitCode !== null
          );

          return said;
        });
    };

    expect(
      'a game that doesn’t answer isn’t waited for, nor left running',
      [
        await silent(
          "process.on('message', () => {}); process.send({ channel: 'ready' });",
          400
        ),
        await silent('process.exit(3)', 5000),
      ],
      ['no answer', 'no answer']
    );

    // One at a time, each being a game's process.
    let answer: () => void = () => {};

    const one = new Rooms(new Store(join(directory, 'one')), {
        heap: 64,
        games: 1,
        rooms: 20,
        emptyFor: 60000,
        idleFor: 60000,
        stuckFor: 60000,
        forgetAfter: 60000,
        settle: ({ people, computers = 0 }) =>
          new Promise((resolve) => {
            answer = () => resolve({ people, computers, options: {} });
          }),
      }),
      asked = readSetup({ people: 2 }),
      settled = (): Promise<string> =>
        one.settle(asked).then(
          () => 'settled',
          (error) => (error instanceof NotNow ? 'not now' : String(error))
        ),
      firstAsked = settled();

    expect(
      'a second game asked for waits its turn',
      await settled(),
      'not now'
    );
    answer();
    expect('and the first is made', await firstAsked, 'settled');

    const again = settled();

    answer();
    expect('after which there can be another', await again, 'settled');
    await one.close();
  }

  // Files, and connections that are refused, of whoever goes half-way or never goes.
  const held = (): number => readdirSync('/dev/fd').length,
    connections = (): Promise<number> =>
      new Promise((resolve) =>
        server.getConnections((error, count) => resolve(count))
      ),
    // One is kept by what asked for the rooms.
    connected = await connections(),
    before = held(),
    leavers = Array.from({ length: 20 }, () => {
      const socket = connect(port, '127.0.0.1', () =>
        socket.write('GET /dist/large.js HTTP/1.1\r\nHost: x\r\n\r\n')
      );

      socket.once('data', () => socket.destroy());
      socket.on('error', () => {});

      return socket;
    }),
    stayers = Array.from({ length: 20 }, () => {
      const socket = connect(
        { port, host: '127.0.0.1', allowHalfOpen: true },
        () =>
          socket.write(
            'GET /elsewhere HTTP/1.1\r\nHost: x\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n'
          )
      );

      socket.resume();
      socket.on('error', () => {});

      return socket;
    });

  await until('they have gone', () =>
    leavers.every(({ destroyed }) => destroyed)
  );
  await wait(800);

  expect(
    'no refused connection is held open',
    (await connections()) <= connected,
    true
  );
  stayers.forEach((socket) => socket.destroy());
  await wait(300);
  expect('nor a file that was half sent', held() <= before + 2, true);

  // Files asked for and never taken.
  const starts: string[] = [],
    idle = Array.from({ length: 30 }, () => {
      const socket = connect(port, '127.0.0.1', () =>
        socket.write('GET /dist/large.js HTTP/1.1\r\nHost: x\r\n\r\n')
      );

      socket.once('data', (data) => {
        starts.push(String(data).slice(9, 12));
        socket.pause();
      });
      socket.on('error', () => {});

      return socket;
    });

  await until('each is answered', () => starts.length === 30);
  expect(
    'an address may ask for only so much at once',
    starts.filter((status) => status === '429').length,
    6
  );

  // Two of its waits, at most, and as long as a connection is kept for another request.
  let open = Infinity;

  for (let tries = 0; tries < 60 && open > connected; tries++) {
    await wait(250);
    open = await connections();
  }

  expect('what stands still is ended', open <= connected, true);
  // This end of each is still open, and is in this process too.
  expect('with its file', held() <= before + idle.length + 2, true);
  idle.forEach((socket) => socket.destroy());

  // Connections that ask for nothing.
  const silent = Array.from({ length: 80 }, () => {
    const socket = connect(port, '127.0.0.1');

    socket.on('error', () => {});

    return socket;
  });

  await wait(500);
  expect(
    'an address may hold only so many open',
    (await connections()) <= 64,
    true
  );
  silent.forEach((socket) => socket.destroy());
  await wait(300);

  // One address has only so many connections, and an IPv6 network counts as one.
  await wait(300);

  const many = Array.from(
      { length: 8 },
      () => new Socket(`ws://127.0.0.1:${port}/play`)
    ),
    opened = await Promise.all(
      many.map(
        (socket) =>
          new Promise<number>((resolve) => {
            socket.on('open', () => resolve(1));
            socket.on('error', () => resolve(0));
          })
      )
    );

  expect(
    'an address has no more connections than it may',
    opened.reduce((all, one) => all + one, 0),
    6
  );
  expect(
    'who a connection is counted as from',
    [
      '1.2.3.4',
      '::ffff:1.2.3.4',
      '2001:db8:1:2:3:4:5:6',
      '2001:db8:1:2::9',
      '::1',
    ].map(countedAs),
    ['1.2.3.4', '1.2.3.4', '2001:db8:1:2', '2001:db8:1:2', '0:0:0:0']
  );

  expect(
    'and the server is still there',
    await raw('GET / HTTP/1.1'),
    'HTTP/1.1 200 OK'
  );

  // Told to stop with its games, as a terminal or systemd tells them all: it finishes.
  many.forEach((socket) => socket.terminate());
  await wait(300);
  children.forEach((child) => child.kill('SIGKILL'));
  await Promise.race([
    rooms.close(),
    wait(10000).then(() => Promise.reject(new Error('never stopped'))),
  ]);
  expect('it stops though its games already have', true, true);
};

run().then(
  (): void => {
    if (failures.length > 0) {
      process.stderr.write(
        `FAIL dedicatedServerEdges: ${
          failures.length
        } of ${checks}\n  ${failures.join('\n  ')}\n`
      );
      process.exit(1);
    }

    process.stdout.write(`PASS dedicatedServerEdges: ${checks} checks\n`);
    process.exit(0);
  },
  (error: unknown): void => {
    children.forEach((child) => child.kill('SIGKILL'));
    process.stderr.write(
      `FAIL dedicatedServerEdges: ${(error as Error).stack}\n  ${failures.join(
        '\n  '
      )}\n`
    );
    process.exit(1);
  }
);
