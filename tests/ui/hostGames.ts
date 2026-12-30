// The host's page between the worker and the pages of players somewhere else (#162): who the worker is told is here
//  and has gone, whatever order their connections come and go in, and what of theirs reaches it.

// Must stay first: modules read `document` as they load.
import './lib/dom';
import './lib/interfaces';

import {
  NETWORK_GLOBAL,
  Network,
  NetworkPipe,
} from '@civ-clone/ui-network/types';
import Transport from '@civ-clone/ui-client/Transport';
import hostGames from '@civ-clone/ui-network/hostGames';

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
  waiting: number;
};

const pipe = (id: string): FakePipe => {
  const messages: ((message: unknown) => void)[] = [],
    closes: (() => void)[] = [],
    made: FakePipe = {
      id,
      got: [],
      closed: false,
      waiting: 0,
      send: (message) => void made.got.push(message),
      buffered: () => made.waiting,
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

// What the page sent the worker, and the worker's way to send the page something for a seat.
const sent: [string, unknown][] = [],
  // What it was told each person is called, each time: kept apart from who is here.
  named: { host: string; guests: { [id: string]: string } }[] = [];
let toPage: (envelope: { seat: string; message: unknown }) => void = () => {};

const transport = {
    send: (channel: string, data: any) =>
      void (channel === 'setOption' && data.name === 'playerNames'
        ? named.push(data.value)
        : sent.push([channel, data])),
    receive: (channel: string, handler: typeof toPage) => {
      if (channel === 'remote') {
        toPage = handler;
      }

      return () => {};
    },
  } as unknown as Transport,
  told = (): string[] =>
    sent
      .splice(0)
      .map(([channel, data]: [string, any]) =>
        channel === 'setOption'
          ? `seats ${data.value.join(',')}`
          : 'here' in data
          ? `here ${data.seat}${
              'copy' in data ? ` holding ${JSON.stringify(data.copy)}` : ''
            }`
          : 'gone' in data
          ? `gone ${data.seat}`
          : `from ${data.seat} ${JSON.stringify(data.message)}`
      ),
  wait = (ms: number): Promise<void> =>
    new Promise((resolve) => setTimeout(resolve, ms)),
  GRACE = 60,
  HELLO = 40;

let arrive: (pipe: NetworkPipe) => void = () => {};

(globalThis as unknown as { [NETWORK_GLOBAL]: Network })[NETWORK_GLOBAL] = {
  isLink: () => true,
  host: async ({ onGuest }) => {
    arrive = onGuest;

    return { link: 'the link', close: () => {} };
  },
  join: async () => pipe('nobody'),
};

(async (): Promise<void> => {
  const hosted = await hostGames(transport, 'https://example.test/', {
    grace: GRACE,
    helloWithin: HELLO,
    renameWithin: HELLO * 4,
  });

  expect('the link is the room’s', hosted.link, 'the link');

  // Connected, and nothing until it says it is here.
  const first = pipe('ann');

  arrive(first);
  first.say({ channel: 'action', data: { name: 'EndTurn' } });
  toPage({ seat: 'ann', message: 'early' });

  expect('a page that hasn’t said it is here has no seat', told(), []);
  expect('and is sent nothing', first.got, []);

  first.say({ hello: true });
  first.say({ hello: true });

  expect('here, once', told(), ['seats ann', 'here ann']);
  expect('a page that gives no name has none', named.at(-1), {
    host: '',
    guests: {},
  });
  expect(
    'and is listed without one',
    hosted.guests().map(({ id, name }) => [id, name]),
    [['ann', '']]
  );

  first.say({ channel: 'action', data: 1 });
  toPage({ seat: 'ann', message: 'yours' });
  toPage({ seat: 'bob', message: 'not yours' });

  expect('what it sends is its own seat’s', told(), [
    'from ann {"channel":"action","data":1}',
  ]);
  expect('and what is its seat’s reaches it', first.got, ['yours']);

  // Back within the wait: never said to have gone.
  first.close();

  const second = pipe('ann');

  arrive(second);
  second.say({ hello: true });

  await wait(GRACE * 2);

  expect('back in time is here again, and never gone', told(), [
    'seats ann',
    'here ann',
  ]);

  // Closed, connected again without a word, and closed: gone all the same, counted from when it was last here.
  second.close();

  const silent = pipe('ann');

  arrive(silent);
  silent.close();

  await wait(GRACE * 2);

  expect('a connection that never says it is here keeps no seat', told(), [
    'seats ',
    'gone ann',
  ]);

  // One that connects and says nothing is closed.
  const mute = pipe('cat');

  arrive(mute);

  await wait(HELLO * 2);

  expect('a page that never says it is here is closed', mute.closed, true);
  expect('with nothing said of it', told(), []);

  // A new connection for a seat whose old one is still open: the old one's words are nobody's.
  const older = pipe('dee'),
    newer = pipe('dee');

  arrive(older);
  older.say({ hello: true });
  arrive(newer);
  older.say({ channel: 'action', data: 'old' });
  told();
  newer.say({ hello: true });
  older.close();

  await wait(GRACE * 2);

  expect('the newer connection is the seat’s', told(), [
    'seats dee',
    'here dee',
  ]);

  // More than anybody playing sends, hellos and all.
  const loud = pipe('eve');

  arrive(loud);

  for (let i = 0; i < 500 && !loud.closed; i++) {
    loud.say({ hello: true, i });
  }

  expect('a page that sends too much is closed', loud.closed, true);

  // One that takes nothing it is sent.
  newer.waiting = 64 * 1024 * 1024;
  toPage({ seat: 'dee', message: 'more' });

  expect('a page that takes nothing it is sent is closed', newer.closed, true);

  // Arriving over and over.
  told();

  let last = pipe('fay');

  for (let i = 0; i < 12; i++) {
    last = pipe('fay');
    arrive(last);
    last.say({ hello: true });
  }

  expect(
    'a player’s page is sent the game only so often',
    told().filter((line) => line === 'here fay').length,
    6
  );
  expect('and the connection that asked again is closed', last.closed, true);

  await wait(GRACE * 2);
  told();

  // Which copy of the game a page says it holds (#2128) is passed on where it could be one, and is nothing otherwise.
  const holding = pipe('wyn'),
    lying = pipe('vic');

  arrive(holding);
  holding.say({ hello: true, copy: '1a2b3c' });
  arrive(lying);
  lying.say({ hello: true, copy: { fingerprint: '1a2b3c' } });

  const long = pipe('una');

  arrive(long);
  long.say({ hello: true, copy: 'a'.repeat(500) });

  expect(
    'the copy a page says it holds is passed on, where it could be one',
    told().filter((line) => line.startsWith('here')),
    ['here wyn holding "1a2b3c"', 'here vic', 'here una']
  );

  holding.close();
  lying.close();
  long.close();
  await wait(GRACE * 2);
  told();

  // What each types as their name comes with the word that they are here, and is only ever a label: cleaned as it
  //  arrives, and never who they are.
  const called = pipe('zed'),
    hostile = pipe('yan'),
    wordless = pipe('xia');

  arrive(called);
  called.say({ hello: true, name: '  Zed   the\u0000 Great\u{E0041}  ' });
  arrive(hostile);
  hostile.say({ hello: true, name: `\u202E${'x'.repeat(200)}` });
  arrive(wordless);
  wordless.say({ hello: true, name: { toString: () => 'ann' } });

  expect(
    'a name is kept without what can’t be seen, and no longer than a name is',
    named.at(-1)?.guests,
    { zed: 'Zed the Great', yan: 'x'.repeat(32) }
  );
  expect(
    'and they are still who their connection says',
    told().filter((line) => line.startsWith('here')),
    ['here zed', 'here yan', 'here xia']
  );
  expect(
    'whoever is listed has their name beside them',
    hosted
      .guests()
      .filter(({ id }) => ['zed', 'yan', 'xia'].includes(id))
      .map(({ id, name }) => [id, name]),
    [
      ['zed', 'Zed the Great'],
      ['yan', 'x'.repeat(32)],
      ['xia', ''],
    ]
  );

  // A name sent in any other message is nobody's.
  called.say({ name: 'Somebody else', channel: 'action', data: 2 });
  called.say({ hello: true, name: 'Somebody else' });

  expect(
    'a name is taken once for a connection',
    named.at(-1)?.guests.zed,
    'Zed the Great'
  );
  told();

  // Back on a new connection, with another name or none.
  called.close();

  const again = pipe('zed');

  arrive(again);
  again.say({ hello: true });

  expect(
    'a page back with no name keeps the one it had',
    named.at(-1)?.guests.zed,
    'Zed the Great'
  );

  again.close();

  const renamed = pipe('zed');

  arrive(renamed);
  renamed.say({ hello: true, name: 'Zee' });

  expect(
    'and one back with another is called that',
    named.at(-1)?.guests.zed,
    'Zee'
  );

  // The host's own.
  hosted.setName('  Hattie\n ');

  expect(
    'the host’s name is told too',
    [named.at(-1)?.host, hosted.name()],
    ['Hattie', 'Hattie']
  );

  const tellings = named.length;

  hosted.setName('Hattie');

  expect('once, while it is the same', named.length, tellings);

  // Cleared letter by letter, as the box says it while it is typed in.
  ['Hatti', 'H', ''].forEach((typed) => hosted.setName(typed, true));

  expect(
    'cleared, the host has no name to show, and their seat keeps the last one that was typed out',
    [hosted.name(), named.at(-1)?.host],
    ['', 'Hattie']
  );

  hosted.setName('');

  expect('and still, once the box is left empty', named.at(-1)?.host, 'Hattie');

  hosted.setName('Hattie');

  hostile.close();
  wordless.close();
  renamed.close();
  await wait(GRACE * 2);

  expect('whoever has gone is no longer named', named.at(-1), {
    host: 'Hattie',
    guests: {},
  });
  told();

  // One name each: whoever comes second is asked for another, on the same connection, and has no seat until then.
  const original = pipe('ora'),
    copycat = pipe('cat'),
    taken = (page: { got: unknown[] }): number =>
      page.got.filter(
        (message) => JSON.stringify(message) === '{"host":"taken"}'
      ).length;

  arrive(original);
  original.say({ hello: true, name: 'Ora' });
  told();
  arrive(copycat);
  copycat.say({ hello: true, name: ' oRA ' });

  expect(
    'a name somebody here has, in any case, is asked again, with no seat yet',
    [taken(copycat), told(), named.at(-1)?.guests, hosted.guests().length],
    [1, [], { ora: 'Ora' }, 1]
  );

  copycat.say({ hello: true, name: 'HATTIE' });

  expect('and so is the host’s', [taken(copycat), told()], [2, []]);

  await wait(HELLO * 2);
  copycat.say({ hello: true, name: 'Cat' });

  expect(
    'as long as it takes them, they join once their name is their own',
    [taken(copycat), told(), named.at(-1)?.guests],
    [2, ['seats ora,cat', 'here cat'], { ora: 'Ora', cat: 'Cat' }]
  );

  // Somebody whose page is loaded again is who they were, though another took their name in that moment.
  original.close();

  const quick = pipe('qui'),
    back = pipe('ora');

  arrive(quick);
  quick.say({ hello: true, name: 'Ora' });
  arrive(back);
  back.say({ hello: true, name: 'Ora' });

  expect(
    'nobody is stopped for a name whose page has gone, nor from coming back as who they were',
    [taken(quick), taken(back), hosted.guests().length],
    [0, 0, 3]
  );

  hosted.setName('Cat');

  expect('the host is told a guest has their name', hosted.nameTaken(), true);

  hosted.setName('Hattie');

  expect('and that nobody does', hosted.nameTaken(), false);

  // Where each has a seat already, which a server knows: a game from before is still everybody's own.
  {
    let enter: (pipe: NetworkPipe) => void = () => {};

    await hostGames(transport, '', {
      connecting: {
        host: async ({ onGuest }) => {
          enter = onGuest;

          return { link: '', close: () => {} };
        },
      },
      hasSeat: (id) => id !== 'new',
    });

    const twins = ['one', 'two', 'new'].map((id) => {
      const page = pipe(id);

      enter(page);
      page.say({ hello: true, name: 'Dom' });

      return taken(page);
    });

    expect('whoever has a seat comes back to it by any name', twins, [0, 0, 1]);
  }

  // Away for longer than anybody is waited for, with their name somebody else's by then.
  back.close();
  await wait(GRACE * 2);

  const late = pipe('ora');

  arrive(late);
  late.say({ hello: true, name: 'Ora' });

  expect(
    'nobody is stopped from coming back as who they were, however late',
    [taken(quick), taken(late), hosted.guests().map(({ id }) => id)],
    [0, 0, ['cat', 'qui', 'ora']]
  );

  // Somebody who never answers.
  const unanswering = pipe('sil');
  let letGo = false;

  unanswering.onClose(() => void (letGo = true));
  arrive(unanswering);
  unanswering.say({ hello: true, name: 'Cat' });
  await wait(HELLO * 2);

  const before = letGo;

  // Another that is taken doesn't start the wait again.
  unanswering.say({ hello: true, name: 'Cat' });
  await wait(HELLO * 3);

  expect(
    'whoever is asked has a while to answer, and not for ever',
    [before, letGo],
    [false, true]
  );

  hosted.setName('Cat');

  expect(
    'the host’s seat isn’t called what a guest is, whatever they typed',
    named.at(-1)?.host,
    'Hattie'
  );

  // They give up their own name part-way through typing, and somebody joins as it.
  hosted.setName('Hatti', true);

  const namesake = pipe('nam');

  arrive(namesake);
  namesake.say({ hello: true, name: 'Hattie' });
  hosted.setName('Hattie');

  expect(
    'nor what a guest has come to be, where it was theirs before',
    [taken(namesake), hosted.nameTaken(), named.at(-1)?.host],
    [0, true, '']
  );

  namesake.close();
  await wait(GRACE * 2);

  expect('until that guest has gone', named.at(-1)?.host, 'Hattie');

  copycat.close();
  quick.close();
  late.close();
  await wait(GRACE * 2);
  told();

  // The host pressing Start is said to the pages that are here, and to nobody else.
  const here = pipe('gus'),
    unheard = pipe('hal'),
    broken = pipe('ivy');

  arrive(here);
  here.say({ hello: true });
  arrive(unheard);
  arrive(broken);
  broken.say({ hello: true });
  broken.send = (): void => {
    throw new Error('gone');
  };
  told();

  hosted.settingUp();

  expect(
    'a page that is here is told the host is setting up',
    here.got.filter((message) => JSON.stringify(message) === '{"host":"setup"}')
      .length,
    1
  );
  hosted.waiting();

  expect(
    'and that it has yet to start one after all',
    here.got.filter(
      (message) => JSON.stringify(message) === '{"host":"waiting"}'
    ).length,
    1
  );
  expect(
    'one that hasn’t said it is here is told nothing',
    unheard.got.length,
    0
  );
  expect('and the game hears nothing of it', told(), []);

  if (failures.length) {
    process.stderr.write(
      `FAIL hostGames\n${failures
        .map((failure) => `  ${failure}`)
        .join('\n')}\n`
    );
    process.exit(1);
  }

  console.log(`PASS hostGames (${checks} checks)`);
  process.exit(0);
})();
