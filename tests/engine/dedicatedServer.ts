// The server for games between people (#165), whole: the server itself with a room and a store on disk, a process for
//  the game as it is built, and players' pages as `joinServer` connects one, over real sockets on this machine.
//
// - making a room takes the key, and only what a game may be set up with;
// - a page of another site, of another version, with no such room, or one too many is refused, each with its reason;
// - the game starts once everybody has joined, each is sent their own player's game, and nobody a copy of it all;
// - with everybody gone it is saved and its process ended, and it is started again as somebody comes back, to the seat
//   they had;
// - its process killed, it is put back from its save, and the pages find it again;
// - with as many games as the server plays, another is refused until one is put away.
//
// `GAME_JS` is the built game (`tools/dedicated-server-test.js`).
import { config } from '../../src/js/server/config';
import { ChildProcess, fork } from 'child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  statSync,
  writeFileSync,
} from 'fs';
import type { AddressInfo } from 'net';
import ChoosePluginSet from '@civ-clone/ui-protocol/Requests/ChoosePluginSet';
import GameSetup, {
  requestSetupData,
} from '@civ-clone/ui-client/lib/gameSetup';
import WorldSizes from '@civ-clone/ui-protocol/Requests/WorldSizes';
import askGame from '../../src/js/server/askGame';
import { askedGame } from '@civ-clone/ui-client/lib/askedGame';
import { NetworkPipe } from '@civ-clone/ui-network/types';
import Rooms from '../../src/js/server/Rooms';
import Store, { nameOf } from '../../src/js/server/Store';
import { WebSocket } from 'ws';
import { join } from 'path';
import { joinServer } from '@civ-clone/ui-network/joinServer';
import { playerOf } from '@civ-clone/ui-network/lib/topologyOf';
import applyDataPatches from '@civ-clone/ui-client/lib/applyDataPatches';
import reconstituteData from '@civ-clone/core-data-client/reconstituteData';
import { readServerLink } from '@civ-clone/ui-network/lib/serverLink';
import { refusalIn } from '@civ-clone/ui-network/lib/refusals';
import serve from '../../src/js/server/serve';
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
  until = async (what: string, done: () => boolean): Promise<void> => {
    for (let i = 0; i < 1800; i++) {
      if (done()) {
        return;
      }

      await new Promise((resolve) => setTimeout(resolve, 50));
    }

    throw new Error(`never: ${what}`);
  };

const directory = mkdtempSync(join(tmpdir(), 'dedicated-server-')),
  page = join(directory, 'page'),
  data = join(directory, 'data'),
  // The processes of games that are played, and of those only asked what there is.
  children: ChildProcess[] = [],
  asked: ChildProcess[] = [],
  KEY = 'the key to make a room with',
  VERSION = 'one';

mkdirSync(join(page, 'dist', 'server'), { recursive: true });
writeFileSync(join(page, 'index.html'), '<title>the page</title>');
writeFileSync(join(page, 'package.json'), '{}');
writeFileSync(join(page, 'dist', 'server', 'server.js'), '');

let asking = false;

const run = async (): Promise<void> => {
  const rooms = new Rooms(new Store(data), {
      heap: 256,
      games: 1,
      rooms: 20,
      emptyFor: 1000,
      idleFor: 60 * 60 * 1000,
      stuckFor: 60 * 1000,
      forgetAfter: 60 * 60 * 1000,
      saveAfter: 200,
      start: () => {
        const child = fork(process.env.GAME_JS!, [], {
          serialization: 'advanced',
          stdio: ['ignore', 'ignore', 'inherit', 'ipc'],
          execArgv: ['--max-old-space-size=256'],
        });

        (asking ? asked : children).push(child);

        return child;
      },
    }),
    settings = {
      address: 'http://localhost',
      createKey: KEY,
      origins: ['https://elsewhere.example'],
      page,
      connections: 100,
      perAddress: 20,
      proxied: false,
    },
    server = serve(rooms, settings, VERSION),
    settle = rooms.settle.bind(rooms);

  rooms.settle = (setup) => {
    asking = true;

    // Its process is started before this returns.
    const settled = settle(setup);

    asking = false;

    return settled;
  };

  await new Promise<void>((resolve) =>
    server.listen(0, '127.0.0.1', () => resolve())
  );

  const address = `127.0.0.1:${(server.address() as AddressInfo).port}`,
    ask = async (path: string, init: RequestInit = {}) => {
      const response = await fetch(`http://${address}${path}`, init);

      return { status: response.status, text: await response.text() };
    },
    make = (setup: unknown, key = KEY) =>
      ask('/rooms', {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}` },
        body: JSON.stringify(setup),
      }),
    SMALL = { people: 2, computers: 1, width: 40, height: 26 };

  expect(
    'the page is served',
    (await ask('/?p2p=1')).text,
    '<title>the page</title>'
  );
  expect(
    'and without what a link carries, that a link is needed',
    (
      await Promise.all(
        ['/', '/index.html', '/?p2p=0', '/?theme=x'].map((path) => ask(path))
      )
    ).map(({ status, text }) => [status, text.includes('open the whole link')]),
    Array(4).fill([200, true])
  );
  expect(
    'but not for a link with more in its address, or its own way of saying yes',
    (
      await Promise.all(
        ['/?theme=x&p2p=1', '/?p2p=true', '/?multiplayer=1'].map((path) =>
          ask(path)
        )
      )
    ).map(({ text }) => text),
    Array(3).fill('<title>the page</title>')
  );
  expect(
    'the games at once are what three quarters of the machine holds at twice a game’s heap',
    [3.8, 1.9, 0.5].map((gb) => config(gb * 1024 ** 3).games),
    [5, 2, 1]
  );

  process.env.GAME_HEAP_MB = '0';

  let noHeap = '';

  try {
    config();
  } catch (error) {
    noHeap = (error as Error).message;
  } finally {
    delete process.env.GAME_HEAP_MB;
  }

  expect(
    'a heap of nothing, which would let any number be played, is refused',
    noHeap,
    "GAME_HEAP_MB must be a number, 64 or more, not '0'."
  );
  expect(
    'nothing beside it is',
    [
      (await ask('/package.json')).status,
      (await ask('/dist/server/server.js')).status,
      (await ask('/dist/%2e%2e/package.json')).status,
      (await ask('/dist//server/server.js')).status,
    ],
    [404, 404, 404, 404]
  );
  expect('a room takes the key', (await make(SMALL, 'another')).status, 401);
  expect(
    'and a page can ask whether it has it',
    [
      await ask('/rooms', { headers: { Authorization: `Bearer ${KEY}` } }),
      (await ask('/rooms', { headers: { Authorization: 'Bearer another' } }))
        .status,
      (await ask('/rooms')).status,
    ],
    [{ status: 200, text: '{"make":true,"at":"http://localhost"}\n' }, 401, 401]
  );

  // In front of the same rooms: who may make games is another's to say, and each address has its own tries.
  {
    const other = serve(rooms, { ...settings, proxied: true }, VERSION),
      theirs = serve(rooms, settings, VERSION, {
        mayMake: async ({ headers }) => headers['x-who'] === 'a friend',
      });

    await Promise.all(
      [other, theirs].map(
        (server) =>
          new Promise<void>((resolve) =>
            server.listen(0, '127.0.0.1', () => resolve())
          )
      )
    );

    const statusAt = async (
        server: typeof other,
        headers: { [name: string]: string }
      ): Promise<number> =>
        (
          await fetch(
            `http://127.0.0.1:${(server.address() as AddressInfo).port}/rooms`,
            { headers }
          )
        ).status,
      from = (address: string, key: string, origin?: string) =>
        statusAt(other, {
          'X-Forwarded-For': address,
          Authorization: `Bearer ${key}`,
          ...(origin === undefined ? {} : { Origin: origin }),
        });

    expect(
      'only the server’s own page may, and not one that may join',
      [
        await from('192.0.2.1', KEY, 'http://localhost'),
        await from('192.0.2.1', KEY, 'https://elsewhere.example'),
        await from('192.0.2.1', KEY, 'null'),
      ],
      [200, 403, 403]
    );

    for (let i = 0; i < 20; i++) {
      await from('192.0.2.2', KEY);
    }

    expect(
      'being right is never too often, and ten times wrong is, all at once too, for that address alone',
      [
        await from('192.0.2.2', KEY),
        (
          await Promise.all(
            Array.from({ length: 12 }, () => from('192.0.2.3', 'a guess'))
          )
        ).sort(),
        await from('192.0.2.3', KEY),
        await from('192.0.2.4', KEY),
      ],
      [200, [...Array(10).fill(401), 429, 429], 429, 200]
    );
    const asked = [];

    for (let i = 0; i < 12; i++) {
      asked.push(await statusAt(other, { 'X-Forwarded-For': '192.0.2.5' }));
    }

    expect(
      'another site’s page can’t use up a visitor’s tries',
      [
        [...new Set(asked)],
        await statusAt(other, {
          'X-Forwarded-For': '192.0.2.5',
          'Sec-Fetch-Site': 'cross-site',
          Authorization: `Bearer ${KEY}`,
        }),
        await from('192.0.2.5', KEY),
      ],
      [[401], 403, 200]
    );
    expect(
      'and something other than the key can say who may',
      [
        await statusAt(theirs, { 'X-Who': 'a friend' }),
        await statusAt(theirs, { Authorization: `Bearer ${KEY}` }),
      ],
      [200, 401]
    );
    other.close();
    theirs.close();
  }
  expect(
    'and only what a game may be set up with',
    [
      (await make({ ...SMALL, people: 0 })).status,
      (await make({ ...SMALL, width: 5000 })).status,
      (await make({ ...SMALL, height: 0 })).status,
      (await make({ ...SMALL, constructor: 1 })).status,
      (await make({ ...SMALL, saveGame: 'x' })).status,
      (await make('no')).status,
    ],
    [400, 400, 400, 400, 400, 400]
  );

  // What there is, asked of the game: as New Game would have it, or why not.
  const outcome = async (setup: object): Promise<unknown> => {
    const { status, text } = await make({ people: 2, ...setup }),
      { error, game, link } = JSON.parse(text);

    return status === 400
      ? error
      : status === 201
      ? { ...game, page: new URL(link).search }
      : text;
  };

  expect('nothing said is New Game’s usual game', await outcome({}), {
    people: 2,
    computers: 3,
    cityStates: 7,
    set: 'civ1-enhanced',
    addOns: ['city-states', 'civilizations'],
    options: {
      topologyId: 'square',
      width: 80,
      height: 50,
      earth: false,
      difficulty: 'Prince',
    },
    page: '?multiplayer=1',
  });
  expect(
    'a size is by name, on any grid',
    await outcome({
      computers: 8,
      size: 'large',
      topology: 'hex-odd-r',
      difficulty: 'King',
      map: '3d',
    }),
    {
      people: 2,
      computers: 8,
      cityStates: 9,
      set: 'civ1-enhanced',
      addOns: ['city-states', 'civilizations'],
      options: {
        topologyId: 'hex-odd-r',
        width: 97,
        height: 70,
        earth: false,
        difficulty: 'King',
      },
      page: '?multiplayer=1&map=3d',
    }
  );
  expect(
    'Civ2 has its own grid, sizes and climate',
    await outcome({
      set: 'civ2',
      addOns: [],
      size: 'large',
      world: { climate: 'wet' },
    }).then((game: any) => [
      game.cityStates,
      game.options.topologyId,
      game.options.width,
      game.options.height,
      game.options.climate,
    ]),
    [0, 'staggered-iso', 75, 120, 1]
  );
  expect(
    'Earth has its own size, on the grid asked for',
    await outcome({ earth: true, topology: 'hex-odd-r', size: 'small' }).then(
      (game: any) => [
        game.options.earth,
        game.options.width,
        game.options.height,
      ]
    ),
    [true, 66, 42]
  );
  expect(
    'with nothing said of computer players, there are as many as fit',
    [
      ((await outcome({ size: 'tiny' })) as any).computers,
      ((await outcome({ people: 6 })) as any).computers,
    ],
    [2, 1]
  );
  // Forty tiles of land, and eight for each: room for five.
  const cramped = {
    computers: 3,
    width: 20,
    height: 20,
    world: { landCoverage: 0.1 },
  };

  expect(
    'there is land enough for everybody, city states among them',
    [
      ((await outcome({ ...cramped, cityStates: 0 })) as any).cityStates,
      await outcome({ ...cramped, cityStates: 1 }),
    ],
    [
      0,
      'There is too little land for 5 players and 1 city states: ask for a larger map, more land or fewer of them.',
    ]
  );
  expect(
    'the land is as it is asked to be',
    await outcome({ set: 'civ1', world: { landCoverage: 0.6 } }).then(
      (game: any) => game.options.landCoverage
    ),
    0.6
  );
  // What the page's game setup asks for is what is made.
  const fromPage = async (
    set: string,
    addOns: string[],
    choose: (setup: GameSetup) => void
  ): Promise<[unknown, unknown]> => {
    const setup = await askGame(
      () => {
        const child = fork(process.env.GAME_JS!, [], {
          serialization: 'advanced',
          stdio: ['ignore', 'ignore', 'inherit', 'ipc'],
        });

        asked.push(child);

        return child;
      },
      async (transport) => {
        await transport.request(new ChoosePluginSet(set, addOns));

        const data = await requestSetupData(transport),
          worldSizes = await transport.request(new WorldSizes());

        return new GameSetup(
          {
            ...data,
            worldSizes,
            game: {
              id: set,
              games: [set],
              originals: {},
              grid: (worldSizes.sizes[0]?.topologyId as any) ?? null,
              grids: null,
              addOns: addOns.map((id) => ({
                id,
                ticked: true,
                conflictsWith: [],
              })),
            },
          },
          { people: 3, elsewhere: { make: async () => true } }
        );
      },
      60000
    );

    choose(setup);

    const { page, ...made } = (await outcome(askedGame(setup, '3d'))) as any,
      people = setup.seats.filter(({ kind }) => kind === 'human').length;

    return [
      {
        ...made,
        options: {
          topologyId: made.options?.topologyId,
          width: made.options?.width,
          height: made.options?.height,
          earth: made.options?.earth,
          difficulty: made.options?.difficulty,
        },
        page,
      },
      {
        people,
        computers: setup.seats.length - setup.cityStates().length - people,
        cityStates: setup.cityStates().length,
        set,
        addOns,
        options: {
          topologyId: setup.topologyId,
          width: setup.width,
          height: setup.height,
          earth: setup.earth,
          difficulty: setup.difficulty,
        },
        page: '?multiplayer=1&map=3d',
      },
    ];
  };

  for (const [what, set, addOns, choose] of [
    [
      'as it opens',
      'civ1-enhanced',
      ['city-states', 'civilizations'],
      () => {},
    ],
    [
      'a large hex map with other numbers',
      'civ1-enhanced',
      ['city-states', 'civilizations'],
      (setup) => {
        setup.chooseGrid('hex-odd-r');
        setup.chooseMap('size:large');
        setup.addSeat();
        setup.chooseCityStates(4);
        setup.difficulty = 'King';
        setup.land.landCoverage = '0.6';
      },
    ],
    [
      'Earth',
      'civ1',
      [],
      (setup) => setup.chooseMap(`earth:${setup.earthSizes()[0]!.key}`),
    ],
    [
      'a size of its own',
      'civ1',
      [],
      (setup) => {
        setup.setCustomSize(60, 44);
        setup.settleCustomSize();
      },
    ],
    [
      'Civ2 with a climate',
      'civ2',
      [],
      (setup) => setup.pickWorldChoice('climate', 'wet'),
    ],
  ] as [string, string, string[], (setup: GameSetup) => void][]) {
    const [made, wanted] = await fromPage(set, addOns, choose);

    expect(`the page’s setup is the game made: ${what}`, made, wanted);
  }

  expect(
    'and what there isn’t is said before there is a link',
    [
      await outcome({ set: 'civ3' }),
      await outcome({ set: 'three-kingdoms' }),
      await outcome({ addOns: ['religon'] }).then((said) =>
        /^addOns: one of .*religion.*, not religon\.$/.test(String(said))
      ),
      await outcome({ difficulty: 'Easy' }),
      await outcome({ size: 'massive' }),
      await outcome({ computers: 6 }),
      await outcome({ addOns: [], cityStates: 1 }),
      await outcome({ cityStates: 15 }),
      await outcome({ set: 'civ2', people: 1, computers: 1 }),
      await outcome({
        computers: 12,
        width: 20,
        height: 20,
        world: { landCoverage: 0.1 },
      }),
      await outcome({ earth: true, topology: 'staggered-iso' }),
      await outcome({ set: 'civ2', world: { climate: 'soggy' } }),
      await outcome({ world: { climate: 'wet' } }),
      await outcome({ world: { landCoverage: 1 } }),
      await outcome({ topology: 'hex-odd-r', width: 40, height: 25 }),
      await outcome({ width: 240, height: 80 }),
    ],
    [
      'set: one of civ1, civ1-enhanced, civ2, civ2-enhanced, not civ3.',
      'set: one of civ1, civ1-enhanced, civ2, civ2-enhanced, not three-kingdoms.',
      true,
      'difficulty: one of Chieftain, Warlord, Prince, King, Emperor, not Easy.',
      'size: one of tiny, small, normal, large, huge, not massive.',
      'computers: this map has room for 7 players, people among them, not 8.',
      'cityStates: this game has none without the city-states add-on.',
      'cityStates: this map has room for 14.',
      'computers: these rules take 3 players or more, people among them, not 2.',
      'There is too little land for 14 players and 3 city states: ask for a larger map, more land or fewer of them.',
      'earth: there is no Earth for these rules on the staggered-iso grid.',
      'world.climate: one of dry, normal, wet, not soggy.',
      'world: one of landCoverage, landSize, maxIterations, not climate.',
      'world.landCoverage: a number from 0.1 to 0.8.',
      'height: an even number, on this grid.',
      'width and height: 20 or more each, and no more than 10240 tiles in all.',
    ]
  );

  // Whoever asks and goes before the answer leaves no room behind, which nobody would have the link to.
  const roomsKept = (): number =>
      readdirSync(data).filter((file) => file.endsWith('.json')).length,
    kept = roomsKept(),
    askedBefore = asked.length;

  await fetch(`http://${address}/rooms`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${KEY}` },
    body: JSON.stringify({ people: 2 }),
    signal: AbortSignal.timeout(100),
  }).catch(() => {});
  await until(
    'the game asked for them has answered',
    () => asked.length > askedBefore && asked.at(-1)!.signalCode !== null
  );
  await new Promise((resolve) => setTimeout(resolve, 100));
  expect('no room is made for somebody who has gone', roomsKept(), kept);

  // Rules that aren't the ones a game has unless told, with one add-on.
  const made = await make({
    ...SMALL,
    set: 'civ2',
    addOns: ['city-states'],
    cityStates: 2,
    topology: 'hex-odd-r',
  });

  expect('a room is made', made.status, 201);

  const link = readServerLink(JSON.parse(made.text).link)!,
    room = link.room,
    here = { server: `ws://${address}/play`, room },
    socketFrom = (origin?: string): any =>
      class extends WebSocket {
        constructor(address: string) {
          super(address, origin === undefined ? {} : { origin });
        }
      },
    enter = (
      key: string,
      to = here,
      version = VERSION,
      origin = 'http://localhost'
    ) =>
      joinServer(to, {
        key: key.padEnd(24, '-'),
        version,
        WebSocket: socketFrom(origin),
        triedFor: 0,
        refused: new Map(),
      }),
    refusal = (joining: Promise<unknown>): Promise<unknown> =>
      joining.then(
        () => 'let in',
        (error) => refusalIn(error) ?? 'not reached'
      );

  expect('the link is to this server', link.server, 'ws://localhost/play');
  expect(
    'the key to a room is not on the disk',
    [
      readdirSync(data).includes(`${nameOf(room)}.json`),
      readdirSync(data).some((file) => file.includes(room)),
    ],
    [true, false]
  );
  expect(
    'who is refused, and why',
    [
      await refusal(enter('ann', here, VERSION, 'https://another.example')),
      await refusal(enter('ann', here, 'two')),
      await refusal(enter('ann', { ...here, room: 'x'.repeat(32) })),
    ],
    ['not reached', 'version', 'no-room']
  );

  type Page = {
    pipe: NetworkPipe;
    got: { channel?: string; host?: string; data?: any }[];
    closed: boolean;
  };

  const arrive = async (key: string, name: string = key): Promise<Page> => {
      const pipe = await enter(key),
        opened: Page = { pipe, got: [], closed: false };

      pipe.onMessage((message: any): void => {
        opened.got.push(message);

        // Whatever they are asked to choose (their civilization, as the game starts), they take the first.
        if (message.channel === 'chooseFromList') {
          pipe.send({
            channel: 'chooseFromList',
            data: (reconstituteData(message.data) as any).choices[0].id,
          });
        }
      });
      pipe.onClose((): void => {
        opened.closed = true;
      });
      pipe.send({ hello: true, name });

      return opened;
    },
    has = ({ got }: Page, channel: string): boolean =>
      got.some((message) => message.channel === channel),
    whose = ({ got }: Page): string | null =>
      playerOf(got.find(({ channel }) => channel === 'gameData')?.data),
    saves = (): string[] =>
      readdirSync(data).filter((file) => file.endsWith('save.gz'));

  let ann = await arrive('ann');

  await until('Ann is told who is waited for', () =>
    ann.got.some(({ host }) => host === 'gathering')
  );
  expect('nothing starts with one of two', has(ann, 'gameData'), false);

  // Bob, as somebody who is there already.
  let bob = await arrive('bob', 'ANN');

  await until('Bob is asked for another name', () =>
    bob.got.some(({ host }) => host === 'taken')
  );
  expect(
    'nothing starts while one of them has the other’s name',
    has(ann, 'gameData'),
    false
  );
  bob.pipe.send({ hello: true, name: 'bob' });

  await until(
    'the game starts',
    () => has(ann, 'gameData') && has(bob, 'gameData')
  );
  await until('somebody is given a turn', () =>
    [ann, bob].some((opened) => has(opened, 'turnStarted'))
  );

  const [annIs, bobIs] = [ann, bob].map(whose);

  expect(
    'each is sent a game of their own',
    [annIs !== null, annIs !== bobIs],
    [true, true]
  );
  expect(
    'nobody is sent a copy of it all',
    [ann, bob].some((opened) => has(opened, 'copy')),
    false
  );
  expect('a third is refused', await refusal(enter('cat')), 'full');

  const other = readServerLink(JSON.parse((await make(SMALL)).text).link)!.room;

  expect(
    'another game waits for room',
    await refusal(enter('ann', { ...here, room: other })),
    'busy'
  );

  await until('it is saved', () => saves().length === 1);
  expect(
    'with the rules asked for',
    /"civ2"/.test((await new Store(data).load(nameOf(room)))!.data),
    true
  );
  expect(
    'with the city states asked for',
    JSON.parse((await new Store(data).load(nameOf(room)))!.data).registries[
      'base-city-state:players'
    ].length,
    2
  );
  expect(
    'on the grid asked for',
    /"_topologyId":"hex-odd-r"/.test(
      (await new Store(data).load(nameOf(room)))!.data
    ),
    true
  );

  // Its process goes: the pages lose it, and find it again.
  children.at(-1)!.kill('SIGKILL');
  await until('the pages are let go', () => ann.closed && bob.closed);

  // With a seat in it, by whatever name.
  [ann, bob] = [await arrive('ann'), await arrive('bob', 'ann')];

  await until(
    'it is put back',
    () => has(ann, 'gameData') && has(bob, 'gameData')
  );
  expect('to the same seats', [whose(ann), whose(bob)], [annIs, bobIs]);
  expect('in a new process', children.length, 2);

  // Somebody arriving in the middle of another's turn doesn't stop it being saved: what they do next is.
  await until('it is somebody’s turn again', () =>
    [ann, bob].some((opened) => has(opened, 'turnStarted'))
  );

  const annsTurn = has(ann, 'turnStarted'),
    playing = annsTurn ? ann : bob,
    at = join(data, `${nameOf(room)}.save.gz`),
    settled = async (): Promise<number> => {
      for (let last = 0; ; ) {
        const now = statSync(at).mtimeMs;

        if (now === last) {
          return now;
        }

        last = now;
        await new Promise((resolve) => setTimeout(resolve, 1500));
      }
    };

  // The one whose turn it isn't, back again.
  const arrived = await arrive(annsTurn ? 'bob' : 'ann');

  await until('they are sent the game', () => has(arrived, 'gameData'));

  if (annsTurn) {
    bob = arrived;
  } else {
    ann = arrived;
  }

  const before = await settled();

  playing.pipe.send({ channel: 'nothing in particular', data: null });
  await until(
    'what is done after that is saved',
    () => statSync(at).mtimeMs > before
  );

  // Opened again by the same player: theirs here, and no longer there.
  const again = await arrive('ann');

  await until('the first page is let go', () => ann.closed);
  await until('and the second has the game', () => has(again, 'gameData'));
  expect('as the same player', whose(again), annIs);

  // Everybody goes.
  again.pipe.close();
  bob.pipe.close();
  await until('its process is ended', () => {
    rooms.tend();

    return children.at(-1)!.signalCode !== null;
  });

  // Only one of them is back: the game is theirs to see, and waits for the other.
  const back = await arrive('bob');

  await until('it is started again', () => has(back, 'gameData'));
  expect('for whoever comes back', whose(back), bobIs);
  expect('from its save', children.length, 3);

  const ann2 = await arrive('ann');

  await until('the other takes their seat', () => has(ann2, 'gameData'));
  expect(
    'with nothing loaded again',
    [whose(ann2), children.length],
    [annIs, 3]
  );

  // The turn goes round: each plays theirs from what their page has been sent, the other is given one, and so it comes
  //  back to whoever was first.
  await until('it is still somebody’s turn', () =>
    [back, ann2].some((opened) => has(opened, 'turnStarted'))
  );

  const count = ({ got }: Page, channel: string): number =>
      got.filter((message) => message.channel === channel).length,
    // The game as a page has it: what it was first sent, with every change since.
    shown = ({ got }: Page): any => {
      const from = got.map(({ channel }) => channel).lastIndexOf('gameData'),
        game = structuredClone(got[from]!.data);

      got
        .slice(from)
        .filter(({ channel }) => channel === 'gameDataPatch')
        .forEach((message) =>
          applyDataPatches(game, structuredClone(message.data), {
            changed: () => {},
          })
        );

      return reconstituteData(game);
    },
    playTurn = async (opened: Page): Promise<void> => {
      for (let step = 0; step < 100; step++) {
        const { player } = shown(opened),
          mandatory = player.mandatoryActions.find(
            ({ _ }: { _: string }) => _ !== 'EndTurn'
          ),
          handled = count(opened, 'actionHandled'),
          act = async (action: object): Promise<void> => {
            opened.pipe.send({ channel: 'action', data: action });
            await until(
              `${JSON.stringify(action)} is done`,
              () => count(opened, 'actionHandled') > handled
            );
          };

        if (mandatory === undefined) {
          return act({ name: 'EndTurn' });
        }

        const { _: name, value } = mandatory;

        if (name === 'ActiveUnit') {
          await act({
            name,
            id: value.id,
            unitAction: 'NoOrders',
            target: value.tile.id,
          });
        } else if (name === 'ChooseResearch') {
          await act({ name, id: value.id, chosen: value.available[0]._ });
        } else {
          throw new Error(`asked for ${name}`);
        }
      }

      throw new Error('a turn that never ran out of things to do');
    },
    [first, second] = has(ann2, 'turnStarted') ? [ann2, back] : [back, ann2],
    [firsts, seconds] = [first, second].map((opened) =>
      count(opened, 'turnStarted')
    );

  await playTurn(first);
  await until(
    'the other has a turn',
    () => count(second, 'turnStarted') > seconds!
  );
  await playTurn(second);
  await until(
    'and it comes round again',
    () => count(first, 'turnStarted') > firsts!
  );
  expect('a whole round is played from the pages', true, true);

  await rooms.close();
  expect(
    'the server stops with nothing left running',
    [...children, ...asked].every(
      ({ exitCode, signalCode }) => exitCode !== null || signalCode !== null
    ),
    true
  );
  expect(
    'and the game kept',
    existsSync(join(data, `${nameOf(room)}.save.gz`)),
    true
  );
  server.close();
};

run().then(
  (): void => {
    if (failures.length > 0) {
      process.stderr.write(
        `FAIL dedicatedServer: ${
          failures.length
        } of ${checks}\n  ${failures.join('\n  ')}\n`
      );
      process.exit(1);
    }

    process.stdout.write(`PASS dedicatedServer: ${checks} checks\n`);
    process.exit(0);
  },
  (error: unknown): void => {
    [...children, ...asked].forEach((child) => child.kill('SIGKILL'));
    process.stderr.write(
      `FAIL dedicatedServer: ${(error as Error).stack}\n  ${failures.join(
        '\n  '
      )}\n`
    );
    process.exit(1);
  }
);
