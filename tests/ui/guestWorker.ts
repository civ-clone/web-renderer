// What stands where the worker would in a guest's page (#162): what it says to the host's page and in what order, as
//  connections come and go, and what it hands the page of a game whose map can't be readied.

import GuestWorker from '@civ-clone/ui-network/GuestWorker';
import { NetworkPipe } from '@civ-clone/ui-network/types';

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

// Long enough for what arrived to be handed on, each message behind the one before.
const settled = (): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, 5));

(async (): Promise<void> => {
  // Whether the map can be readied, and the grids asked for.
  let ready: boolean | Error = true;

  const asked: string[] = [],
    worker = new GuestWorker(async (topologyId: string): Promise<boolean> => {
      asked.push(topologyId);

      if (ready instanceof Error) {
        throw ready;
      }

      return ready;
    }),
    heard: unknown[] = [],
    said: string[] = [];

  let failed = 0;

  worker.addEventListener('message', (event): void => {
    heard.push((event as MessageEvent).data);
  });
  worker.onHost = (what): void => void said.push(what);
  worker.onFailed = (): void => void failed++;

  // Posted before anything is connected, and while a connection is away.
  worker.postMessage({ channel: 'getOptions', data: 'early' });

  const first = pipe();

  worker.attach(first);

  expect(
    'the host is told this page is here before anything that was waiting to be sent',
    first.got,
    [{ hello: true }, { channel: 'getOptions', data: 'early' }]
  );

  // What the player typed as their name goes with the word that this page is here, each time it says so.
  {
    const called = new GuestWorker(async () => true),
      one = pipe(),
      two = pipe();

    called.name = 'Zed';
    called.attach(one);
    one.close();
    called.attach(two);

    expect(
      'the name goes with each word that the page is here',
      [one.got, two.got],
      [[{ hello: true, name: 'Zed' }], [{ hello: true, name: 'Zed' }]]
    );
  }

  worker.postMessage({ channel: 'action', data: 'now' });

  expect('what is posted while connected goes at once', first.got.at(-1), {
    channel: 'action',
    data: 'now',
  });

  first.say({ host: 'setup' });
  first.say({ channel: 'gameData', data: {} });
  first.say({ channel: 'turnEnded', data: null });
  await settled();

  expect("what the host's page says of its own is not the game's", said, [
    'setup',
  ]);
  expect('the map is readied for the game that arrives', asked, ['square']);
  expect('and the game is handed on, then what came after it', heard, [
    { channel: 'gameData', data: {} },
    { channel: 'turnEnded', data: null },
  ]);

  first.close();
  worker.postMessage({ channel: 'action', data: 'while away' });
  worker.postMessage({ channel: 'chooseFromList', data: 'an answer' });

  const second = pipe();

  worker.attach(second);

  expect(
    'a new connection is told the page is here first, then what waited for it, but no order from before',
    second.got,
    [{ hello: true }, { channel: 'chooseFromList', data: 'an answer' }]
  );
  expect('nothing was sent down the one that had gone', first.got.length, 3);

  // Connected again, the game this connection sends not yet here: the page still has the game from before.
  worker.postMessage({ channel: 'action', data: 'of the old game' });
  worker.postMessage({ channel: 'chooseFromList', data: 'another answer' });

  expect(
    'an order given before the game as it stands has arrived is not passed on, and anything else is',
    second.got.slice(2),
    [{ channel: 'chooseFromList', data: 'another answer' }]
  );

  // What the connection before it still had to say is nothing to the page now, its game least of all.
  const before = heard.length;

  first.say({ channel: 'gameData', data: {} });
  await settled();
  worker.postMessage({ channel: 'action', data: 'of the old game still' });

  expect(
    'a game from the connection that was replaced is not handed on, and lets no order through',
    [heard.length - before, second.got.length],
    [0, 3]
  );

  second.say({ channel: 'gameData', data: {} });
  await settled();
  worker.postMessage({ channel: 'action', data: 'of this game' });

  expect('once it has, orders go again', second.got.at(-1), {
    channel: 'action',
    data: 'of this game',
  });

  // A game whose map can't be readied.
  ready = false;
  heard.splice(0);

  second.say({ channel: 'gameData', data: {} });
  second.say({ channel: 'gameDataPatch', data: [] });
  await settled();

  expect(
    'a game whose map can’t be readied is not handed on, nor what follows it',
    heard,
    []
  );
  expect('the page is told, once', failed, 1);
  expect(
    'the connection is let go',
    [second.closed, worker.failed],
    [true, true]
  );

  worker.postMessage({ channel: 'action', data: 'after' });

  const third = pipe();

  worker.attach(third);

  expect(
    'and no other is kept or told anything',
    [third.closed, third.got],
    [true, []]
  );

  // A game that can't be readied, from a connection replaced while it was tried: nothing of this page's has failed.
  let slowFailed = 0,
    slowHeard = 0,
    answer: (ready: boolean) => void = (): void => {};

  const slow = new GuestWorker(
      (): Promise<boolean> =>
        new Promise((resolve): void => {
          answer = resolve;
        })
    ),
    gone = pipe(),
    kept = pipe();

  slow.onFailed = (): void => void slowFailed++;
  slow.addEventListener('message', (): void => void slowHeard++);
  slow.attach(gone);
  gone.say({ channel: 'gameData', data: {} });
  await settled();
  slow.attach(kept);
  answer(false);
  await settled();

  expect(
    'a game that couldn’t be readied, from a connection since replaced, fails nothing',
    [slowFailed, slowHeard, slow.failed, kept.closed],
    [0, 0, false, false]
  );

  kept.say({ channel: 'gameData', data: {} });
  await settled();
  answer(true);
  await settled();

  expect(
    'and the game from the one that replaced it is handed on',
    slowHeard,
    1
  );

  // Nor once the one that replaced it has closed too, with none yet in its place.
  kept.close();
  gone.say({ channel: 'gameData', data: {} });
  await settled();
  answer(true);
  await settled();

  expect(
    'nor is it handed on once the one that replaced it has closed',
    slowHeard,
    1
  );

  // The same when readying it throws.
  const broken = new GuestWorker(async (): Promise<boolean> => {
      throw new Error('no art');
    }),
    last = pipe(),
    error = console.error;

  let brokenFailed = 0,
    brokenHeard = 0;

  broken.onFailed = (): void => void brokenFailed++;
  broken.addEventListener('message', (): void => void brokenHeard++);
  broken.attach(last);

  console.error = (): void => {};
  last.say({ channel: 'gameData', data: {} });
  last.say({ channel: 'gameDataPatch', data: [] });
  await settled();
  console.error = error;

  expect(
    'a map whose readying throws is one that can’t be readied',
    [brokenFailed, brokenHeard, last.closed],
    [1, 0, true]
  );

  if (failures.length) {
    process.stderr.write(
      `FAIL guestWorker\n${failures
        .map((failure) => `  ${failure}`)
        .join('\n')}\n`
    );
    process.exit(1);
  }

  console.log(`PASS guestWorker (${checks} checks)`);
  process.exit(0);
})();
