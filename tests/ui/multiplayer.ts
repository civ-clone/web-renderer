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
import { SetUpGame, addMainMenuExtra } from '@civ-clone/ui-client/lib/mainMenu';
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

  for (const index of [0, 1, 2, 3]) {
    document.body.innerHTML = '';
    askMultiplayer(
      transport,
      {
        host: () => void done.push('host'),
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
    [['host', 'join'], [{ people: 2 }], ['file']]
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
