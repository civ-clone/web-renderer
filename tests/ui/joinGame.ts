// A guest's page keeping its connection to the host (#162): made again when it goes, given up on after so many
//  tries, and left alone once the game has turned out to be one the page can't draw.

// Must stay first: the connecting code is looked for on the page before it is fetched.
import './lib/page';

import {
  NETWORK_GLOBAL,
  Network,
  NetworkPipe,
} from '@civ-clone/ui-network/types';
import GuestWorker from '@civ-clone/ui-network/GuestWorker';
import {
  currentProgress,
  holdProgress,
} from '@civ-clone/ui-platform/lib/progress';
import joinGame from '@civ-clone/ui-network/joinGame';

const failures: string[] = [];
let checks = 0;

const expect = (description: string, actual: unknown, expected: unknown) => {
  checks++;

  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    failures.push(
      `${description}\n    expected: ${JSON.stringify(
        expected
      )}\n    actual:   ${JSON.stringify(actual)}`
    );
  }
};

type FakePipe = NetworkPipe & {
  say(message: unknown): void;
  got: unknown[];
  closed: boolean;
};

const pipe = (): FakePipe => {
  const messages: ((message: unknown) => void)[] = [],
    closes: (() => void)[] = [],
    made: FakePipe = {
      id: 'host',
      got: [],
      closed: false,
      send: (message) => void made.got.push(message),
      buffered: () => 0,
      onMessage: (handler) => void messages.push(handler),
      onClose: (handler) => void closes.push(handler),
      onState: () => {},
      close: () => {
        if (made.closed) {
          return;
        }

        made.closed = true;
        closes.forEach((handler) => handler());
      },
      say: (message) => messages.forEach((handler) => handler(message)),
    };

  return made;
};

// What each try to connect gets: a pipe, or nothing, which is the host not being found.
const tries: (FakePipe | null)[] = [];
let joins = 0;

(globalThis as unknown as { [NETWORK_GLOBAL]: Network })[NETWORK_GLOBAL] = {
  isLink: () => true,
  host: async () => ({ link: 'the link', close: () => {} }),
  join: async () => {
    joins++;

    const next = tries.shift();

    if (!next) {
      throw new Error('nobody there');
    }

    return next;
  },
};

const settled = (): Promise<void> =>
    new Promise((resolve) => setTimeout(resolve, 5)),
  stage = (): string | null => currentProgress()?.stage ?? null;

(async (): Promise<void> => {
  let ready = true,
    lost = 0;

  const worker = new GuestWorker(async (): Promise<boolean> => ready),
    first = pipe(),
    second = pipe();

  tries.push(first);

  const looked: boolean[] = [];

  await joinGame(worker, 'the link', {
    lost: () => void lost++,
    looking: (still) => void looked.push(still),
    rename: async (taken) => taken,
  });

  expect('the host is told the page is here', first.got, [{ hello: true }]);
  expect(
    'and the page says it is waiting for a game',
    stage(),
    'Network.waiting'
  );

  first.say({ host: 'setup' });
  await settled();

  expect('then that the host is setting one up', stage(), 'Network.settingUp');

  first.say({ host: 'waiting' });
  await settled();

  expect(
    'and that it is waiting again if the host stops',
    stage(),
    'Network.waiting'
  );

  first.say({ channel: 'gameData', data: {} });
  await settled();

  expect('and nothing once the game has arrived', stage(), null);

  // The connection goes: made again, and the host told the page is here.
  tries.push(null, second);
  first.close();
  await settled();

  expect(
    'a connection that goes is made again, after a try that failed',
    [joins, second.got, lost],
    [3, [{ hello: true }], 0]
  );
  expect(
    'the page is told the host is being looked for once a try has failed, and that they were found',
    looked.splice(0),
    [true, false]
  );

  second.say({ host: 'setup' });
  await settled();

  expect(
    'what the host says is said on the new connection too',
    stage(),
    'Network.settingUp'
  );

  second.say({ channel: 'gameData', data: {} });
  await settled();

  // Gone, and nobody found in as many tries as are made.
  second.close();
  await settled();

  expect(
    'after five tries that fail, the page is told it has gone, once',
    [joins, lost, stage()],
    [8, 1, null]
  );
  expect(
    'having been told, once, that they were being looked for',
    looked.splice(0),
    [true]
  );

  // Somebody there has this player's name: another is asked for once, though the connection goes meanwhile.
  {
    const twin = new GuestWorker(async () => true),
      one = pipe(),
      two = pipe(),
      askedFor: string[] = [],
      held: boolean[] = [];
    let answer: (name: string) => void = () => {};

    tries.splice(0);
    tries.push(one, two);
    twin.name = 'Zed';
    twin.postMessage({ channel: 'getOptions' });

    await joinGame(twin, 'the link', {
      lost: () => {},
      rename: (taken) => {
        askedFor.push(taken);

        // As the window that asks does.
        const letGo = holdProgress();

        held.push(letGo !== null);

        return new Promise((resolve) => {
          answer = (name): void => {
            letGo?.();
            resolve(name);
          };
        });
      },
    });

    one.say({ host: 'gathering' });
    one.say({ host: 'taken' });
    await settled();

    expect(
      'a name that is taken is asked again, with nothing said over the question, then or later',
      [askedFor, held, stage()],
      [['Zed'], [true], null]
    );

    one.close();
    await settled();
    twin.postMessage({ channel: 'getMore' });

    expect(
      'a connection that goes meanwhile isn’t made again until they answer',
      [two.got, stage()],
      [[], null]
    );

    answer('Zed 2');
    await settled();

    expect(
      'and then is, as who they are now, with what wasn’t heeded',
      [askedFor, two.got, stage()],
      [
        ['Zed'],
        [
          { hello: true, name: 'Zed 2' },
          { channel: 'getOptions' },
          { channel: 'getMore' },
        ],
        'Network.waiting',
      ]
    );

    // Told again on the same connection: that name is somebody's too.
    two.say({ host: 'gathering' });
    two.say({ host: 'taken' });
    await settled();
    two.got.splice(0);
    answer('Zed 3');
    await settled();

    expect(
      'and is asked again where that one is taken, and told what it waits for after',
      [askedFor, two.got[0], stage()],
      [
        ['Zed', 'Zed 2'],
        { hello: true, name: 'Zed 3' },
        'Network.Server.gathering',
      ]
    );

    two.say({ channel: 'gameData', data: {} });
    await settled();
    twin.terminate();
    await settled();
  }

  joins = 0;

  // A game the page can't draw: the connection is let go, and not looked for again.
  let unreadyLost = 0;

  const unready = new GuestWorker(async (): Promise<boolean> => ready),
    third = pipe(),
    spare = pipe();

  tries.splice(0);
  tries.push(third, spare);
  joins = 0;

  await joinGame(unready, 'the link', {
    lost: () => void unreadyLost++,
    rename: async (taken) => taken,
  });

  ready = false;
  third.say({ channel: 'gameData', data: {} });
  await settled();

  expect(
    'a game that can’t be drawn here is let go, and the host not looked for again',
    [third.closed, unready.failed, joins, unreadyLost, spare.got, stage()],
    [true, true, 1, 0, [], null]
  );

  if (failures.length) {
    process.stderr.write(
      `FAIL joinGame\n${failures.map((failure) => `  ${failure}`).join('\n')}\n`
    );
    process.exit(1);
  }

  console.log(`PASS joinGame (${checks} checks)`);
  process.exit(0);
})();
