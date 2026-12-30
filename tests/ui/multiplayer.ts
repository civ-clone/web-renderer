// Multiplayer, from the main menu (#162, #2128, #165): asked for by the page's address, as `p2p` was before it, and in
//  both interfaces' menus then; each way to play with others does what it says; and a link that is pasted is read, or
//  said not to be one, and gone to.
//
// Run over the fake store (`tools/saved-game.js`), for the saves the menu reads.

// Must stay first: `Window.ts` reads `document.body` as it loads.
import { document } from './lib/dom';
import './lib/interfaces';
import './lib/grids';
import './lib/artPacks';
import './lib/selectValue';
import MainMenu from '@civ-clone/ui-interface-classic/components/MainMenu';
import TitleMenu from '@civ-clone/ui-interface-modern/components/TitleMenu';
import Transport from '@civ-clone/ui-client/Transport';
import { GameSetup, SetupData } from '@civ-clone/ui-client/lib/gameSetup';
import {
  SetUpGame,
  addMainMenuExtra,
  provideNewGame,
} from '@civ-clone/ui-client/lib/mainMenu';
import GameSetupForm from '@civ-clone/ui-interface-modern/components/GameSetupForm';
import GameSetupWindow from '@civ-clone/ui-interface-classic/components/GameSetupWindow';
import ServerWindow from '@civ-clone/ui-network/components/ServerWindow';
import makeOnServer from '@civ-clone/ui-network/lib/makeOnServer';
import {
  makesServerGame,
  serverPage,
} from '@civ-clone/ui-network/lib/serverGame';
import multiplayerAsked from '@civ-clone/ui-client/lib/multiplayer';
import { applyInterface } from '@civ-clone/ui-platform/lib/interfaceMode';
import { assetStore } from '@civ-clone/ui-assets/AssetStore';
import { setBuild } from '@civ-clone/ui-client/lib/build';
import i18next from 'i18next';
import i18nOptions from '@civ-clone/ui-game/app/i18nOptions';
import {
  askMultiplayer,
  multiplayerMenuExtra,
} from '@civ-clone/ui-menus/components/multiplayer';
import JoinLinkWindow from '@civ-clone/ui-network/components/JoinLinkWindow';
import { openGameLink, readGameLink } from '@civ-clone/ui-network/lib/gameLink';
import hostWhenAsked from '@civ-clone/ui-network/lib/hostWhenAsked';
import type { HostedGuests } from '@civ-clone/ui-network/hostGames';
import { resetStore } from './lib/FakeStore';

setBuild({ version: '0.0.0@test', musicWorkletUrl: 'dist/musicWorklet.js' });

const failures: string[] = [];
let checks = 0,
  finished = false;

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

// A suite that stops before its checks would otherwise pass in silence (#473).
process.on('exit', (code: number): void => {
  if (code === 0 && !finished) {
    process.stderr.write(`FAIL multiplayer: stopped after ${checks} checks\n`);
    process.exitCode = 1;
  }
});

Object.defineProperty(globalThis, 'navigator', {
  configurable: true,
  value: {
    storage: {
      persisted: async (): Promise<boolean> => false,
      persist: async (): Promise<boolean> => true,
    },
  },
});

assetStore.hasAllAssets = async (): Promise<boolean> => true;
assetStore.importedCount = async (): Promise<number> => 289;

const settle = async (): Promise<void> => {
    for (let i = 0; i < 5; i++) {
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  },
  transport = {
    send: (): void => {},
    receive: (): (() => void) => () => {},
    receiveOnce: (): (() => void) => () => {},
    request: (): Promise<unknown> => new Promise(() => {}),
  } as unknown as Transport,
  top = (): HTMLElement =>
    Array.from(document.querySelectorAll<HTMLElement>('dialog[open]')).pop()!,
  press = (element: Element, key: string): void =>
    void element.dispatchEvent(
      new (globalThis as any).KeyboardEvent('keydown', {
        key,
        bubbles: true,
        cancelable: true,
      })
    );

(async (): Promise<void> => {
  await i18next.init({ ...i18nOptions, lng: 'en' });
  await import('./lib/strings');
  resetStore();

  expect(
    'asked for by `multiplayer`, or by `p2p` as links already sent have it, and `multiplayer` counts where both are there',
    [
      '',
      '?multiplayer=1',
      '?multiplayer=true',
      '?multiplayer=0',
      '?p2p=1',
      '?p2p=0',
      '?p2p=1&multiplayer=0',
      '?p2p=0&multiplayer=1',
      '?p2p=1&multiplayer=',
    ].map((search) => multiplayerAsked(search)),
    [false, true, true, false, true, false, false, true, false]
  );

  // The setup's seats.
  const data = {
      worldSizes: null,
      civilizations: ['Roman', 'Greek', 'Zulu', 'Aztec', 'Indian'].map(
        (name) => ({ name, leaders: [] })
      ),
      difficulties: [],
      existing: {},
      aiClients: ['Simple'],
    } as unknown as SetupData,
    people = (preset = {}): number =>
      new GameSetup(data, preset).seats.filter(({ kind }) => kind === 'human')
        .length;

  expect(
    'a setup opened for two people has two people’s seats among as many as any other, and one otherwise',
    [
      people(),
      people({ people: 2 }),
      new GameSetup(data, { people: 2 }).seats.length ===
        new GameSetup(data).seats.length,
    ],
    [1, 2, true]
  );

  // Another game with less room: the first and fifth of five are people's.
  const few = {
      ...data,
      civilizations: data.civilizations.slice(0, 3),
    } as SetupData,
    seats = ['human', 'computer', 'computer', 'computer', 'human'].map(
      (kind, index) => ({ kind, name: `Seat ${index + 1}` })
    ) as { kind: 'human' | 'computer'; name: string }[];

  expect(
    'and where another game has room for fewer, the last computers’ seats go and people keep theirs',
    new GameSetup(few, { seats }).seats.map(({ kind, name }) => [kind, name]),
    [
      ['human', 'Seat 1'],
      ['computer', 'Seat 2'],
      ['human', 'Seat 5'],
    ]
  );

  // The menu's item, in both menus.
  const done: string[] = [];

  addMainMenuExtra(
    multiplayerMenuExtra(() => transport, {
      host: () => void done.push('host'),
      server: () => void done.push('server'),
      join: () => void done.push('join'),
    })
  );

  for (const name of ['modern', 'classic']) {
    applyInterface(name, null);
    document.body.innerHTML = '';

    const element = document.createElement('div');

    document.body.append(element);

    const menu =
      name === 'modern'
        ? new TitleMenu(element, transport)
        : new MainMenu(element, transport);

    await settle();

    const item = Array.from(
      element.querySelectorAll<HTMLElement>('button')
    ).find((button) => button.textContent?.startsWith('Multiplayer'));

    expect(`${name}: the menu offers it`, item !== undefined, true);

    if (name === 'modern') {
      press(document.body, 'm');
    } else {
      item?.click();
    }

    await settle();

    expect(
      `${name}: and it asks which way to play`,
      Array.from(
        top().querySelectorAll(name === 'modern' ? '.ui-choice-name' : 'option')
      ).map((row) => row.textContent?.trim()),
      [
        'Host a game in this browser',
        'Make a game on a server',
        'Take turns, by file or on this computer',
        'Join with a link',
        'Open a game file you were sent',
      ]
    );

    menu.remove();
  }

  // What each way does.
  applyInterface('modern', null);

  const input = document.createElement('input'),
    clicked: string[] = [],
    createElement = document.createElement.bind(document);

  const presets: unknown[] = [],
    setUp: SetUpGame = (preset) => void presets.push(preset);

  for (const index of [0, 1, 2, 3, 4]) {
    document.body.innerHTML = '';
    askMultiplayer(
      transport,
      {
        host: () => void done.push('host'),
        server: () => void done.push('server'),
        join: () => void done.push('join'),
      },
      setUp
    );

    const window = top();

    window.querySelectorAll<HTMLElement>('.ui-choice-row')[index]!.click();

    // The browser's own file picker, which nothing here opens.
    (document as any).createElement = (tag: string) => {
      const made = createElement(tag);

      if (tag === 'input') {
        (made as any).click = (): void =>
          void clicked.push((made as HTMLInputElement).type);
      }

      return made;
    };
    window.querySelector<HTMLElement>('.btn-primary')!.click();
    (document as any).createElement = createElement;
    await settle();
  }

  expect(
    'hosting and joining are the page’s to do, turns open the setup for two people, and a file is chosen',
    [done, presets, clicked],
    [['host', 'server', 'join'], [{ people: 2 }], ['file']]
  );

  // Hosting, as the page does it.
  const log: string[] = [],
    answers: ((works: boolean) => void)[] = [];

  let mayShow = true;

  const host = hostWhenAsked({
      open: () => {
        log.push('open');

        return new Promise((resolve, reject) =>
          answers.push((works) =>
            works ? resolve({ link: 'the link' } as HostedGuests) : reject()
          )
        );
      },
      mayShow: () => mayShow,
      show: ({ link }) => void log.push(link),
      failed: () => void log.push('failed'),
    }),
    logged = async (): Promise<string[]> => {
      await settle();

      return log.splice(0);
    };

  void host();
  void host();
  answers.shift()!(false);

  expect(
    'a room that can’t be opened is said once, however often it was asked for',
    await logged(),
    ['open', 'failed']
  );

  void host();
  mayShow = false;
  answers.shift()!(true);

  expect(
    'it can be tried again, and doesn’t interrupt whoever has gone on to something else',
    await logged(),
    ['open']
  );

  mayShow = true;
  void host();

  expect('and the same room is shown the next time', await logged(), [
    'the link',
  ]);

  // Links.
  const ROOM = 'room=abcdefghijklmnopqrstuv';

  expect(
    'a link is a page’s address with a room in it, to a browser’s game or a server’s, with or without its start',
    [
      ` https://civ.one/?p2p=1#${ROOM}.host&v=2\n`,
      `http://localhost:8090/?multiplayer=1#server=ws://localhost:8090/play&${ROOM}`,
      `civ.one/?multiplayer=1#${ROOM}`,
      `play.example.com:8443/?multiplayer=1#${ROOM}`,
      `localhost:8090/?multiplayer=1#${ROOM}`,
      `https://civ.one/#${ROOM}`,
      'https://civ.one/?multiplayer=1',
      `javascript:alert(1)#${ROOM}`,
      `data:text/html,x#${ROOM}`,
      'hello',
      '',
    ].map((typed) => readGameLink(typed)),
    [
      `https://civ.one/?p2p=1#${ROOM}.host&v=2`,
      `http://localhost:8090/?multiplayer=1#server=ws://localhost:8090/play&${ROOM}`,
      `https://civ.one/?multiplayer=1#${ROOM}`,
      `https://play.example.com:8443/?multiplayer=1#${ROOM}`,
      `http://localhost:8090/?multiplayer=1#${ROOM}`,
      `https://civ.one/?multiplayer=1#${ROOM}`,
      null,
      null,
      null,
      null,
      null,
    ]
  );

  const going = (href: string, link: string): string[] => {
    const went: string[] = [];

    openGameLink(link, {
      href,
      assign: (to: string | URL) => void went.push(`to ${to}`),
      reload: () => void went.push('reload'),
    });

    return went;
  };

  expect(
    'and is gone to: loaded again where only what follows the # is new, as nothing would load by itself',
    [
      going('https://civ.one/?multiplayer=1', `https://civ.one/#${ROOM}`),
      going(
        'https://civ.one/?multiplayer=1',
        `https://civ.one/?multiplayer=1#${ROOM}`
      ),
    ],
    [
      [`to https://civ.one/#${ROOM}`],
      [`to https://civ.one/?multiplayer=1#${ROOM}`, 'reload'],
    ]
  );

  // The window that asks for one.
  document.body.innerHTML = '';

  const joined: string[] = [];

  new JoinLinkWindow((link) => void joined.push(link));

  let window = top(),
    box = window.querySelector('input') as HTMLInputElement;

  box.value = 'https://civ.one/';
  press(box, 'Enter');
  await settle();

  expect(
    'what isn’t a link is said not to be one, and the window stays',
    [
      joined,
      window.isConnected,
      window.querySelector('[role="alert"]')?.textContent !== '',
      box.getAttribute('aria-invalid'),
    ],
    [[], true, true, 'true']
  );

  box.value = `https://civ.one/#${ROOM}`;
  box.dispatchEvent(new Event('input', { bubbles: true }));

  expect(
    'which is no longer said once something else is typed',
    [
      window.querySelector('[role="alert"]')?.textContent,
      box.hasAttribute('aria-invalid'),
    ],
    ['', false]
  );

  press(box, 'Enter');
  await settle();

  expect(
    'and one that is is joined, the window going',
    [joined, window.isConnected],
    [[`https://civ.one/?multiplayer=1#${ROOM}`], false]
  );

  new JoinLinkWindow((link) => void joined.push(link));
  window = top();
  press(window, 'Escape');

  expect(
    'Escape joins nothing',
    [joined.length, window.isConnected],
    [1, false]
  );

  // Making a game on a server: which, its key, the setup, and the link.
  expect(
    'a server is an https address, or this machine, and its page is the one for making games',
    [
      'play.example.com',
      ' https://play.example.com:8443/?multiplayer=1#room=x ',
      'localhost:8090',
      'http://127.0.0.1:8090/',
      'http://play.example.com',
      'https://me:secret@play.example.com',
      'ftp://play.example.com',
      'javascript:alert(1)',
      '',
    ].map((typed) => serverPage(typed)),
    [
      'https://play.example.com/?multiplayer=1#make=1',
      'https://play.example.com:8443/?multiplayer=1#make=1',
      'http://localhost:8090/?multiplayer=1#make=1',
      'http://127.0.0.1:8090/?multiplayer=1#make=1',
      null,
      null,
      null,
      null,
      null,
    ]
  );
  expect(
    'which is known by its address, where a key can be sent from it',
    [
      ['https://play.example.com', '?multiplayer=1', '#make=1'],
      ['https://play.example.com', '', '#make=1'],
      ['https://play.example.com', '?multiplayer=1', ''],
      ['http://play.example.com', '?multiplayer=1', '#make=1'],
    ].map(([origin, search, hash]) =>
      makesServerGame({ origin: origin!, search: search!, hash: hash! })
    ),
    [true, false, false, false]
  );

  Object.defineProperty(globalThis.window, 'location', {
    configurable: true,
    value: new URL('https://play.example.com/?multiplayer=1'),
  });

  const kept = new Map<string, string>(),
    asked: [string, string, unknown][] = [],
    type = (value: string): void => {
      box = top().querySelector('input') as HTMLInputElement;
      box.value = value;
      press(box, 'Enter');
    },
    alert = (): string =>
      top().querySelector('[role="alert"]')?.textContent ?? '';

  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (name: string) => kept.get(name) ?? null,
      setItem: (name: string, value: string) => void kept.set(name, value),
      removeItem: (name: string) => void kept.delete(name),
    },
  });

  const went: string[] = [];

  new ServerWindow((page) => void went.push(page));
  type('http://play.example.com');
  await settle();

  const refused = [went.length, alert() !== ''];

  type('play.example.com');
  await settle();
  new ServerWindow(() => {});

  expect(
    'a server is gone to, and offered the next time',
    [refused, went, (top().querySelector('input') as HTMLInputElement).value],
    [
      [0, true],
      ['https://play.example.com/?multiplayer=1#make=1'],
      'play.example.com',
    ]
  );
  press(top(), 'Escape');

  let answer: () => [number, unknown] = () => [401, { error: 'no' }];

  (globalThis as any).fetch = async (path: string, init: any) => {
    asked.push([
      `${init.method ?? 'GET'} ${path}`,
      init.headers.Authorization,
      init.body === undefined ? null : JSON.parse(init.body),
    ]);

    const [status, said] = answer();

    return {
      status,
      ok: status < 400,
      json: async () => {
        if (said === null) {
          throw new SyntaxError();
        }

        return said;
      },
    };
  };

  // Which windows are modal: one that isn't is behind one that is, and out of reach.
  const modal = new WeakSet<object>(),
    dialog = (document.createElement('dialog') as any).constructor.prototype,
    showModal = dialog.showModal;

  dialog.showModal = function (this: HTMLElement): void {
    modal.add(this);
    showModal.call(this);
  };

  const answering = {
    ...transport,
    request: async (): Promise<unknown> => [],
  } as unknown as Transport;

  for (const name of ['classic', 'modern'] as const) {
    applyInterface(name, null);
    document.body.innerHTML = '';
    kept.clear();
    asked.length = 0;

    const joins: string[] = [];

    let opened: HTMLElement | null = null;

    const withdraw = provideNewGame(
      () => {},
      (preset) => {
        const window = new (
          name === 'modern' ? GameSetupForm : GameSetupWindow
        )(answering, data, () => void joins.push('started here'), preset);

        opened = window.element() as HTMLElement;
      }
    );

    makeOnServer((link) => void joins.push(link));
    answer = () => [401, { error: 'no' }];
    type('wrong');
    await settle();

    const wrong = [alert(), kept.size, opened === null, modal.has(top())];

    answer = () => [404, null];
    type('right');
    await settle();

    const closed = alert();

    answer = () => [200, { make: true, at: 'https://other.example.com' }];
    type('right');
    await settle();

    const elsewhere = alert();

    answer = () => [200, { make: true, at: 'https://play.example.com' }];
    type(' right ');
    await settle();

    expect(
      `${name}: the key is asked for until the server takes it, and is then kept for its page alone`,
      [
        wrong,
        closed.startsWith('Games can’t be made'),
        elsewhere.endsWith(': https://other.example.com'),
        [...kept.values()],
      ],
      [['That isn’t this server’s key.', 0, true, true], true, true, ['right']]
    );

    const window = opened! as HTMLElement,
      make = Array.from(window.querySelectorAll('button')).find(
        ({ textContent }) => textContent?.includes('Make the game')
      )! as HTMLButtonElement;

    expect(
      `${name}: the setup asks what the server takes, and not who plays each seat`,
      [
        window.querySelectorAll('[name="civilization"], [name="name"]').length,
        window.querySelectorAll('[name="map"]').length,
        make !== undefined,
      ],
      [0, 1, true]
    );

    // Whether the setup has been let go, its keyboard back on the button, before a window opens over it.
    let holds: boolean | null = null;

    dialog.showModal = function (this: HTMLElement): void {
      holds = !make.disabled;
      modal.add(this);
      showModal.call(this);
    };

    asked.length = 0;
    answer = () => [400, { error: 'size: not that one.' }];
    make.click();
    await settle();

    const said = top().textContent ?? '';

    expect(
      `${name}: what the server won’t have is said in its words, and the setup stays`,
      [
        said.includes('size: not that one.'),
        modal.has(top()),
        holds,
        window.isConnected,
        make.disabled,
      ],
      [true, true, true, true, false]
    );
    press(top(), 'Escape');

    holds = null;

    // Changed since: asked for again, and the setup is still there.
    answer = () => [401, { error: 'no' }];
    make.click();
    await settle();

    const forgotten = [kept.size, modal.has(top()), holds];

    kept.set('civ.server.key', 'the good one');
    type('mistyped');
    await settle();
    forgotten.push(kept.size);

    answer = () => [200, { make: true, at: 'https://play.example.com' }];
    type('newer');
    await settle();
    answer = () => [201, { link: `https://play.example.com/#${ROOM}` }];
    make.click();
    await settle();

    const last = asked[asked.length - 1]!,
      link = top().querySelector('input') as HTMLInputElement;

    expect(
      `${name}: a key that has changed is asked for again, and the game made with it, its link shown`,
      [
        forgotten,
        [...kept.values()],
        last[0],
        last[1],
        (last[2] as any).people,
        window.isConnected,
        link.value,
        joins,
      ],
      [
        [0, true, true, 1],
        ['newer'],
        'POST /rooms',
        'Bearer newer',
        2,
        false,
        `https://play.example.com/#${ROOM}`,
        [],
      ]
    );

    const ready = top(),
      join = Array.from(ready.querySelectorAll('button')).find(
        ({ textContent }) => textContent?.includes('Join the game')
      )!;

    // The browser's own click is what Enter on a button is, so the window has to leave it be.
    press(join, 'Enter');
    press(ready, 'Enter');

    expect(
      `${name}: Enter doesn’t lose the link`,
      [ready.isConnected, modal.has(ready)],
      [true, true]
    );
    join.click();

    expect(`${name}: and joined from there`, joins, [
      `https://play.example.com/#${ROOM}`,
    ]);
    withdraw();
  }

  finished = true;

  if (failures.length) {
    process.stderr.write(
      `FAIL multiplayer (${failures.length} of ${checks}):\n  ${failures.join(
        '\n  '
      )}\n`
    );
    process.exit(1);
  }

  process.stdout.write(`PASS multiplayer (${checks} checks)\n`);
  process.exit(0);
})().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
