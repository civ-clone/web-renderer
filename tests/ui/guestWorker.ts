// What stands where the worker would in a guest's page (#162): what it says to the host's page and in what order, as
//  connections come and go, and what it hands the page of a game whose map can't be readied.

import GuestWorker from '@civ-clone/ui-network/GuestWorker';
import {
  changesBetween,
  copyOf,
  fileOf,
} from '@civ-clone/ui-protocol/lib/gameCopy';
import { pack } from '@civ-clone/ui-protocol/lib/packed';
import { NetworkPipe } from '@civ-clone/ui-network/types';
import i18next, { t } from 'i18next';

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
  await i18next.init({ lng: 'en', resources: {} });
  await import('@civ-clone/ui-network/translations/en');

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

  // Told its player's name is taken, the page says again what the host didn't heed, once it has another.
  {
    const twin = new GuestWorker(async () => true),
      only = pipe();

    twin.name = 'Zed';
    twin.postMessage({ channel: 'getOptions' });
    twin.attach(only);
    twin.postMessage({ channel: 'later' });
    only.say({ host: 'taken' });
    await settled();
    twin.postMessage({ channel: 'while asked' });
    only.got.splice(0);
    twin.rename('Zed 2');

    expect('what followed a name that was taken is sent again', only.got, [
      { hello: true, name: 'Zed 2' },
      { channel: 'getOptions' },
      { channel: 'later' },
      { channel: 'while asked' },
    ]);
  }

  // A connection that goes before the host has answered, and the next one refused for the name the player has just
  //  changed: nothing asked for is lost, and they aren't asked again.
  {
    const twin = new GuestWorker(async () => true),
      one = pipe(),
      two = pipe(),
      said: string[] = [];

    twin.onHost = (host) => void said.push(host);
    twin.name = 'Zed';
    twin.postMessage({ channel: 'getOptions' });
    twin.attach(one);
    one.close();
    twin.attach(two);

    expect('what was never answered is asked again', two.got, [
      { hello: true, name: 'Zed' },
      { channel: 'getOptions' },
    ]);

    two.got.splice(0);
    twin.rename('Zed 2');
    two.say({ host: 'taken' });
    await settled();

    expect(
      'a name given while the one before it was being refused is said then',
      [said, two.got],
      [[], [{ hello: true, name: 'Zed 2' }, { channel: 'getOptions' }]]
    );
  }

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

  // The whole game, which the host sends for this player to keep a copy of (#2128): kept here, and nothing of the
  //  page's. A save the page asks for is that copy.
  {
    const file = {
        format: 2,
        meta: { turn: 1 },
        entities: [{ id: 'A-1', n: 1 }, { id: 'B-1' }],
        game: 'the game',
      },
      next = {
        ...file,
        meta: { turn: 2 },
        entities: [{ id: 'A-1', n: 2 }, { id: 'B-1' }, { id: 'C-1' }],
      },
      one = copyOf(file),
      two = copyOf(next, one),
      about = { game: 'the game', opensAs: 'Player-2' },
      whole = {
        ...about,
        turn: 1,
        whole: await pack(fileOf(one)),
        fingerprint: one.fingerprint,
      },
      changes = {
        ...about,
        turn: 2,
        changes: await pack(JSON.stringify(changesBetween(one, two))),
      },
      // Their file: the host's, called what it was saved as here, and theirs to open.
      named = (name: string): string =>
        JSON.stringify({
          ...next,
          meta: { ...next.meta, name },
          opensAs: 'Player-2',
        }),
      keeper = new GuestWorker(async () => true),
      link = pipe(),
      told: { channel: string; data: any }[] = [],
      moment = (): Promise<void> =>
        new Promise((resolve) => setTimeout(resolve, 200));

    keeper.addEventListener('message', (event): void => {
      told.push((event as MessageEvent).data);
    });
    keeper.attach(link);

    keeper.postMessage({ channel: 'save', data: { name: 'mine' } });
    keeper.postMessage({
      channel: 'save',
      data: { name: 'auto', autosave: 'autosave', details: { turn: 2 } },
    });
    keeper.postMessage({
      channel: 'save',
      data: { name: 'over', handOver: true },
    });
    await moment();

    expect(
      'a save asked for before the game has come to keep is said to have failed, as is one to carry the game over, which the page waits on; one nobody asked for is not',
      told.map(({ channel, data }) => [channel, data.handOver === true]),
      [
        ['saveFailed', false],
        ['saveFailed', true],
      ]
    );
    expect('and the host is asked for none of them', link.got, [
      { hello: true },
    ]);

    // The same of a game on a server (#165), which is nobody's page.
    {
      const seated = new GuestWorker(async () => true),
        server = pipe(),
        why: unknown[] = [];

      seated.addEventListener('message', (event): void => {
        const { message, whole } = (event as MessageEvent).data.data;

        why.push(message, whole);
      });
      seated.attach(server);
      server.say({ host: 'kept' });
      seated.postMessage({
        channel: 'save',
        data: { name: 'over', handOver: true },
      });
      await moment();

      expect(
        'on a server, carrying the game over fails for a reason of its own',
        [why, told[1]?.data.message],
        [[t('Network.Server.noCarry'), true], t('Network.noCarry')]
      );
      expect(
        'which is not the one a player’s page gives',
        t('Network.Server.noCarry') === t('Network.noCarry'),
        false
      );
    }

    link.say({ channel: 'copy', data: whole });
    await moment();

    expect(
      'the game sent to keep is kept and not handed to the page, and a save taken as turn 2 started waits for turn 2',
      [told.length, keeper.copy.fingerprint, keeper.copy.turn],
      [2, one.fingerprint, 1]
    );

    link.say({ channel: 'copy', data: changes });
    await moment();

    const kept = told[2];

    expect(
      'what changed in it brings the copy up to date, and the save that waited is kept from it, for the browser to keep',
      [
        keeper.copy.fingerprint,
        keeper.copy.turn,
        told.length,
        kept?.channel,
        kept?.data.name,
        kept?.data.kind,
        kept?.data.details,
        kept?.data.data instanceof Blob,
        kept === undefined
          ? null
          : await new Response(
              (kept.data.data as Blob)
                .stream()
                .pipeThrough(new DecompressionStream('gzip'))
            ).text(),
      ],
      [
        two.fingerprint,
        2,
        3,
        'autosaveGame',
        'auto',
        'autosave',
        { turn: 2, game: 'the game' },
        true,
        named('auto'),
      ]
    );

    keeper.postMessage({
      channel: 'save',
      data: { name: 'mine', details: { turn: 2 } },
    });
    keeper.postMessage({
      channel: 'save',
      data: { name: 'theirs', passOn: true },
    });
    await moment();

    expect(
      'a save is then their copy, as their own file, of this game; passing it on is not theirs',
      told.slice(3),
      [
        {
          channel: 'saveGame',
          data: {
            name: 'mine',
            data: named('mine'),
            details: { turn: 2, game: 'the game' },
          },
        },
      ]
    );
    expect('still with nothing asked of the host', link.got.length, 1);

    // Asked for when the copy is already of the turn, it is kept at once; one for a turn the copy is past is not kept
    //  at all, as that turn's is not this.
    keeper.postMessage({
      channel: 'save',
      data: { name: 'at once', autosave: 'autosave', details: { turn: 2 } },
    });
    keeper.postMessage({
      channel: 'save',
      data: { name: 'too late', autosave: 'autosave', details: { turn: 1 } },
    });
    await moment();

    expect(
      'a save taken as a turn starts is kept at once from a copy of that turn, and never from a later one',
      told.slice(4).map(({ channel, data }) => [channel, data.name]),
      [['autosaveGame', 'at once']]
    );

    // The page is sent a game: another, for all this can tell, so the copy held isn't saved as it until the host
    //  says it is of it.
    link.say({ channel: 'gameData', data: {} });
    await moment();
    keeper.postMessage({ channel: 'save', data: { name: 'whose?' } });
    keeper.postMessage({
      channel: 'save',
      data: { name: 'whose?', autosave: 'start', details: { turn: 2 } },
    });
    await moment();

    expect(
      'once the page is sent a game, the copy held is not saved as it',
      told.slice(5).map(({ channel }) => channel),
      ['gameData', 'saveFailed']
    );

    link.say({
      channel: 'copy',
      data: { ...about, turn: 2, held: 'another' },
    });
    await moment();

    expect(
      'nor where the host says another copy is the one, which is then asked for',
      [told.length, link.got.slice(1)],
      [7, [{ channel: 'copy', data: null }]]
    );

    link.say({
      channel: 'copy',
      data: { ...about, turn: 2, held: two.fingerprint },
    });
    await moment();
    keeper.postMessage({ channel: 'save', data: { name: 'mine again' } });
    await moment();

    expect(
      'until the host says the copy held is the one: the save that waited is kept, and a save is the copy again',
      told.slice(7).map(({ channel, data }) => [channel, data.name]),
      [
        ['autosaveGame', 'whose?'],
        ['saveGame', 'mine again'],
      ]
    );

    // What doesn't fit the copy held: the whole game is asked for, once for a round.
    link.say({ channel: 'copy', data: changes });
    link.say({ channel: 'copy', data: { ...changes, changes: 'nonsense' } });
    link.say({ channel: 'copy', data: null });
    await moment();

    expect(
      'what doesn’t fit the copy held is not kept, and the whole game is asked for once',
      [keeper.copy.fingerprint, link.got.slice(1)],
      [
        two.fingerprint,
        [
          { channel: 'copy', data: null },
          { channel: 'copy', data: null },
        ],
      ]
    );

    link.say({
      channel: 'copy',
      data: { ...changes, turn: 3, changes: 'nonsense' },
    });
    link.say({
      channel: 'copy',
      data: { ...changes, turn: 3, changes: 'nonsense' },
    });
    await moment();

    expect(
      'and once more for the next round, where it still hasn’t come',
      link.got.length,
      4
    );

    link.say({ channel: 'copy', data: whole });
    await moment();
    link.say({ channel: 'copy', data: whole });
    link.say({ channel: 'copy', data: { ...changes, game: 'another' } });
    await moment();

    expect(
      'and again once it has come',
      [keeper.copy.fingerprint, link.got.length],
      [one.fingerprint, 5]
    );

    // A new connection is told which copy is held.
    link.close();

    const again = pipe();

    keeper.attach(again);

    expect('a new connection is told which copy this page holds', again.got, [
      { hello: true, copy: one.fingerprint },
    ]);

    // A save that waits is for the game the copy was of when it was asked for: the host starts another, whose copy
    //  comes to the same turn, and it is not kept as that one's.
    const second = new GuestWorker(async () => true),
      line = pipe(),
      got: { channel: string; data: any }[] = [],
      other = copyOf({ ...next, game: 'another game' });

    second.addEventListener('message', (event): void => {
      got.push((event as MessageEvent).data);
    });
    second.attach(line);
    line.say({ channel: 'copy', data: whole });
    await moment();
    second.postMessage({
      channel: 'save',
      data: { name: 'waits', autosave: 'autosave', details: { turn: 2 } },
    });
    line.say({ channel: 'gameData', data: {} });
    line.say({
      channel: 'copy',
      data: {
        game: 'another game',
        opensAs: 'Player-2',
        turn: 2,
        whole: await pack(fileOf(other)),
        fingerprint: other.fingerprint,
      },
    });
    await moment();
    second.postMessage({ channel: 'save', data: { name: 'the new one' } });
    await moment();

    expect(
      'a save that waited for one game’s copy is not kept from another’s, which a save asked for then is of',
      got
        .filter(({ channel }) => channel !== 'gameData')
        .map(({ channel, data }) => [channel, JSON.parse(data.data).game]),
      [['saveGame', 'another game']]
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
